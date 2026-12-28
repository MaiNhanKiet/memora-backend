import { isUUID } from 'class-validator';
import { ASSET_UPLOAD_RULES, type ResolvedAsset } from '@app/contracts';
import type { AssetFiles } from '../../../shared/experience-grpc/asset-files';
import {
  receiveFile,
  sendFile,
} from '../../../shared/experience-grpc/file-transfer';
import type { BlankFiles, BlankUpload } from '../application/ai-blanks.port';
import { isGlb } from '../domain/glb-file';
import { downloadFile, DownloadRefused } from './safe-download';

const CHECK_TIMEOUT_MS = 5000;
const TRANSFER_TIMEOUT_MS = 2 * 60 * 1000;
const REFERENCE_TYPES: readonly string[] = ['image/jpeg', 'image/png'];
const MODEL_TYPE = 'model/gltf-binary';

/** Files of customers in the storage of Experience, and models from Meshy. */
export class ExperienceBlankFiles implements BlankFiles {
  constructor(
    private readonly assets: AssetFiles,
    /** `host:port` of the configured address of Meshy. */
    private readonly makerHost: string,
  ) {}

  async isReference(userId: string, assetId: string): Promise<boolean> {
    return (await this.findReference(userId, assetId)) !== undefined;
  }

  async readReference(
    userId: string,
    assetId: string,
  ): Promise<string | undefined> {
    const file = await this.findReference(userId, assetId);
    if (!file) return undefined;
    const { url } = await this.assets.getUrl(userId, file.id);
    const bytes = await receiveFile(url, TRANSFER_TIMEOUT_MS);
    return `data:${file.mimeType};base64,${bytes.toString('base64')}`;
  }

  async downloadModel(url: string): Promise<Buffer | undefined> {
    try {
      const file = await downloadFile(url, {
        trustedHost: this.makerHost,
        maxBytes: ASSET_UPLOAD_RULES.MODEL_3D.maxBytes,
        timeoutMs: TRANSFER_TIMEOUT_MS,
      });
      return isGlb(file) ? file : undefined;
    } catch (error: unknown) {
      if (error instanceof DownloadRefused) return undefined;
      throw error;
    }
  }

  async reserve(userId: string, file: Buffer): Promise<BlankUpload> {
    const { assetId, uploadUrl, headers } = await this.assets.createUpload({
      actor: { userId },
      assetType: 'MODEL_3D',
      fileName: 'phoi-ai.glb',
      mimeType: MODEL_TYPE,
      sizeBytes: file.length,
      isPrivate: true,
    });
    return { assetId, url: uploadUrl, headers };
  }

  store({ url, headers }: BlankUpload, file: Buffer): Promise<void> {
    return sendFile({ uploadUrl: url, headers }, file, TRANSFER_TIMEOUT_MS);
  }

  private async findReference(
    userId: string,
    assetId: string,
  ): Promise<ResolvedAsset | undefined> {
    if (!isUUID(assetId)) return undefined;
    const id = assetId.toLowerCase();
    const files = await this.assets.resolve([id], {
      verifyStored: true,
      timeoutMs: CHECK_TIMEOUT_MS,
    });
    const file = files.get(id);
    return file?.assetType === 'IMAGE' &&
      REFERENCE_TYPES.includes(file.mimeType) &&
      file.uploadedByUserId === userId &&
      file.stored === true
      ? file
      : undefined;
  }
}
