import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  AssetFiles,
  codeOf,
} from '../../../shared/experience-grpc/asset-files';
import { receiveFile } from '../../../shared/experience-grpc/file-transfer';
import { drawSoundWave } from '../domain/sound-wave-picture';
import type { ScannableRing } from './memory-ring.reader';
import { SCAN_PICTURES, type ScanPictures } from './scan-pictures.port';

const TRANSFER_MS = 3000;
const RESOLVE_MS = 3000;
/** A scan waits this long for pictures that are new; the others are there at the next scan. */
const DRAW_MS = 4000;
const AT_ONCE = 8;

export interface ScanTarget {
  readonly id: string;
  readonly key: string;
}

/** A picture of each sound wave, made when it is scanned the first time. An artwork never changes. */
@Injectable()
export class ScanTargets {
  private readonly logger = new Logger(ScanTargets.name);
  private readonly stored = new Set<string>();

  constructor(
    private readonly files: AssetFiles,
    @Inject(SCAN_PICTURES) private readonly pictures: ScanPictures,
  ) {}

  /** Rejects while the storage is away. A single picture that cannot be made is left out. */
  async of(rings: readonly ScannableRing[]): Promise<ScanTarget[]> {
    const until = Date.now() + DRAW_MS;
    const isNew = ({ artworkAssetId }: ScannableRing) =>
      !this.stored.has(artworkAssetId);
    await each(rings.filter(isNew), until, async ({ artworkAssetId }) => {
      if (await this.pictures.has(keyOf(artworkAssetId))) {
        this.stored.add(artworkAssetId);
      }
    });
    const missing = rings.filter(isNew);
    if (missing.length > 0) await this.draw(missing, until);
    return rings
      .filter((ring) => !isNew(ring))
      .map(({ ringItemId, artworkAssetId }) => ({
        id: ringItemId,
        key: keyOf(artworkAssetId),
      }));
  }

  private async draw(
    rings: readonly ScannableRing[],
    until: number,
  ): Promise<void> {
    const links = await this.links(
      rings.map(({ artworkAssetId }) => artworkAssetId),
    );
    await each([...links], until, async ([assetId, url]) => {
      try {
        const svg = (await receiveFile(url, TRANSFER_MS)).toString('utf8');
        const png = drawSoundWave(svg);
        if (!png) throw new Error('The artwork is no sound wave');
        await this.pictures.save(keyOf(assetId), png);
        this.stored.add(assetId);
      } catch (error: unknown) {
        this.logger.warn(
          `Artwork ${assetId} cannot be scanned (${codeOf(error)})`,
        );
      }
    });
    const left = rings.filter(
      ({ artworkAssetId }) => !this.stored.has(artworkAssetId),
    );
    if (left.length > 0) {
      this.logger.warn(`${left.length} rings are not compared in this scan`);
    }
  }

  /** Experience signs private links only when all files are models or artworks, so the types come first. */
  private async links(ids: readonly string[]): Promise<Map<string, string>> {
    const known = await this.files.resolve(ids, {
      verifyStored: false,
      timeoutMs: RESOLVE_MS,
    });
    const artworks = [...known.values()]
      .filter(({ assetType }) => assetType === 'ARTWORK')
      .map(({ id }) => id);
    const signed = await this.files.resolve(artworks, {
      verifyStored: false,
      withPrivateLinks: true,
      timeoutMs: RESOLVE_MS,
    });
    return new Map(
      [...signed.values()].flatMap(({ id, url }) => (url ? [[id, url]] : [])),
    );
  }
}

/** Of the prefix the worker may read. */
function keyOf(artworkAssetId: string): string {
  return `personalization/ar/${artworkAssetId}.png`;
}

/** A few at once; none is begun after `until`. */
async function each<T>(
  items: readonly T[],
  until: number,
  work: (item: T) => Promise<void>,
): Promise<void> {
  for (
    let start = 0;
    start < items.length && Date.now() < until;
    start += AT_ONCE
  ) {
    await Promise.all(items.slice(start, start + AT_ONCE).map(work));
  }
}
