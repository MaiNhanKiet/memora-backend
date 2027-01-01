import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type {
  AssetStorage,
  PresignedLink,
  StoredRange,
} from '../application/asset-storage.port';

export interface S3AssetStorageConfig {
  readonly endpoint: string;
  /** The host a browser can reach, used only to sign links; defaults to `endpoint`. */
  readonly publicEndpoint?: string;
  readonly region: string;
  readonly bucket: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
}

/** Garage and other S3 servers: path-style addresses, checksums only when required. */
export class S3AssetStorage implements AssetStorage {
  readonly available = true;
  private readonly client: S3Client;
  private readonly signer: S3Client;

  constructor(private readonly config: S3AssetStorageConfig) {
    this.client = this.createClient(config.endpoint);
    this.signer =
      config.publicEndpoint === undefined
        ? this.client
        : this.createClient(config.publicEndpoint);
  }

  async presignUpload(
    key: string,
    file: { readonly mimeType: string; readonly sizeBytes: number },
    expiresInSeconds: number,
  ): Promise<PresignedLink> {
    const expiresAt = new Date(Date.now() + expiresInSeconds * 1000);
    const url = await getSignedUrl(
      this.signer,
      new PutObjectCommand({
        Bucket: this.config.bucket,
        Key: key,
        ContentType: file.mimeType,
        ContentLength: file.sizeBytes,
      }),
      {
        expiresIn: expiresInSeconds,
        // Unsigned unless listed here, and then any type and size would be accepted.
        signableHeaders: new Set(['content-type', 'content-length']),
      },
    );
    return { url, expiresAt };
  }

  async presignRead(
    key: string,
    file: { readonly mimeType: string; readonly fileName: string },
    expiresInSeconds: number,
    signedAt = new Date(),
  ): Promise<PresignedLink> {
    const expiresAt = new Date(signedAt.getTime() + expiresInSeconds * 1000);
    const url = await getSignedUrl(
      this.signer,
      new GetObjectCommand({
        Bucket: this.config.bucket,
        Key: key,
        ResponseContentType: file.mimeType,
        ResponseContentDisposition: `inline; filename*=UTF-8''${encodeFileName(file.fileName)}`,
      }),
      { expiresIn: expiresInSeconds, signingDate: signedAt },
    );
    return { url, expiresAt };
  }

  async readRange(
    key: string,
    start: number,
    end: number,
  ): Promise<StoredRange | undefined> {
    try {
      const { Body, ContentRange } = await this.client.send(
        new GetObjectCommand({
          Bucket: this.config.bucket,
          Key: key,
          Range: `bytes=${start}-${end}`,
        }),
      );
      const objectSize = Number(ContentRange?.split('/')[1]);
      // Without it the server sent the whole object: do not read that into memory.
      if (Body === undefined || !Number.isSafeInteger(objectSize)) {
        throw new Error('Object storage ignored the range request');
      }
      return { bytes: await Body.transformToByteArray(), objectSize };
    } catch (error: unknown) {
      if (error instanceof S3ServiceException) {
        const status = error.$metadata.httpStatusCode;
        if (status === 404) return undefined;
        // An empty object has no range at all.
        if (status === 416) return { bytes: new Uint8Array(), objectSize: 0 };
      }
      throw error;
    }
  }

  async exists(key: string): Promise<boolean> {
    try {
      await this.client.send(
        new HeadObjectCommand({ Bucket: this.config.bucket, Key: key }),
      );
      return true;
    } catch (error: unknown) {
      if (
        error instanceof S3ServiceException &&
        error.$metadata.httpStatusCode === 404
      ) {
        return false;
      }
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.config.bucket, Key: key }),
    );
  }

  private createClient(endpoint: string): S3Client {
    return new S3Client({
      endpoint,
      region: this.config.region,
      forcePathStyle: true,
      credentials: {
        accessKeyId: this.config.accessKeyId,
        secretAccessKey: this.config.secretAccessKey,
      },
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
  }
}

/** EXPERIENCE_OBJECT_STORAGE_* is not set. */
export class UnconfiguredAssetStorage implements AssetStorage {
  readonly available = false;

  presignUpload(): Promise<PresignedLink> {
    return this.unavailable();
  }

  presignRead(): Promise<PresignedLink> {
    return this.unavailable();
  }

  readRange(): Promise<StoredRange | undefined> {
    return this.unavailable();
  }

  exists(): Promise<boolean> {
    return this.unavailable();
  }

  delete(): Promise<void> {
    return this.unavailable();
  }

  private unavailable(): Promise<never> {
    return Promise.reject(new Error('Object storage is not configured'));
  }
}

/** RFC 5987: encodeURIComponent leaves ' ( ) * as they are. */
function encodeFileName(fileName: string): string {
  return encodeURIComponent(fileName).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}
