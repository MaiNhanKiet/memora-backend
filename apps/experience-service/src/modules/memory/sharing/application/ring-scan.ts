import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import {
  AR_FRAME_MAX_BYTES,
  AR_FRAME_REASONS,
  MEMORY_REASONS,
  type MemoryUnlockResponse,
  type RingScanRequest,
  type RingScanResponse,
  type ScannedMemoryRequest,
  type ScannedMemoryUnlockRequest,
  type SharedMemory,
} from '@app/contracts';
import { memoryRefusal } from '../../shared/application/memory-errors';
import {
  MEMORY_REPOSITORY,
  type MemoryRepository,
} from '../../shared/application/memory.repository';
import {
  MEMORY_RINGS,
  type MemoryRings,
} from '../../shared/application/memory-rings.port';
import { SharedMemories, hashOf, isToken, newToken } from './shared-memories';
import { SHARING_STORE, type SharingStore } from './sharing-store.port';

const SCAN_SECONDS = 15 * 60;
/** Commerce compares the first rings of these that have a sound wave. */
const CANDIDATES_MAX = 1000;

/**
 * A camera frame of a ring instead of the link (MEM-04). The PIN is still needed. The frame is never
 * stored, and a memory that is not shared is never compared.
 */
@Injectable()
export class RingScan {
  constructor(
    @Inject(MEMORY_REPOSITORY) private readonly memories: MemoryRepository,
    @Inject(MEMORY_RINGS) private readonly rings: MemoryRings,
    @Inject(SHARING_STORE) private readonly store: SharingStore,
    private readonly shared: SharedMemories,
  ) {}

  async scan({ frame }: RingScanRequest): Promise<RingScanResponse> {
    if (!(frame instanceof Uint8Array) || frame.byteLength === 0) {
      throw new BadRequestException(AR_FRAME_REASONS.INVALID);
    }
    if (frame.byteLength > AR_FRAME_MAX_BYTES) {
      throw new BadRequestException(AR_FRAME_REASONS.TOO_LARGE);
    }
    const candidates = await this.memories.listShared(CANDIDATES_MAX);
    if (candidates.length === 0) return { matched: false };
    const match = await this.rings.match(
      frame,
      candidates.map(({ ringItemId }) => ringItemId),
    );
    const { frameWidth, frameHeight } = match;
    const found = candidates.find(
      ({ ringItemId }) => ringItemId === match.ringItemId,
    );
    if (!found) return { matched: false, frameWidth, frameHeight };
    const scanToken = newToken();
    await this.store.save(scanKey(scanToken), found.id, SCAN_SECONDS);
    return {
      matched: true,
      scanToken,
      expiresAt: new Date(Date.now() + SCAN_SECONDS * 1000).toISOString(),
      confidence: match.confidence,
      quad: match.quad,
      frameWidth,
      frameHeight,
      ring: match.ring,
    };
  }

  async unlock({
    scanToken,
    pin,
  }: ScannedMemoryUnlockRequest): Promise<MemoryUnlockResponse> {
    return this.shared.unlock({ memoryId: await this.require(scanToken), pin });
  }

  async get({
    scanToken,
    unlockToken,
  }: ScannedMemoryRequest): Promise<SharedMemory> {
    const memoryId = await this.require(scanToken);
    return this.shared.get({ memoryId, unlockToken });
  }

  private async require(scanToken: string): Promise<string> {
    const memoryId = isToken(scanToken)
      ? await this.store.read(scanKey(scanToken))
      : undefined;
    if (!memoryId || !(await this.shared.findOpen(memoryId))) {
      throw memoryRefusal(MEMORY_REASONS.SCAN_NOT_FOUND);
    }
    return memoryId;
  }
}

function scanKey(token: string): string {
  return `scan:${hashOf(token)}`;
}
