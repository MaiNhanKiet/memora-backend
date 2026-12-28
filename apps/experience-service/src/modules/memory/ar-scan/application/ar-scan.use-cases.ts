import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AR_FRAME_MAX_BYTES,
  AR_FRAME_MAX_TARGETS,
  type GetMemoryByArScanRequest,
  type GetMemoryBySessionResponse,
  type MemoryUnlockResponse,
  type ScanMemoryArRequest,
  type ScanMemoryArResponse,
  type UnlockMemoryByArScanRequest,
} from '@app/contracts';
import {
  AR_TARGET_SIGNER,
  withArTarget,
  type ArTargetSigner,
} from '../../cards/application/ar-target-signer.port';
import {
  MEMORY_CARD_REPOSITORY,
  type MemoryCardRecord,
  type MemoryCardRepository,
} from '../../cards/application/memory-card.repository';
import { mapContentsWithPresignedUrls } from '../../contents/application/memory-content.mapper';
import {
  MEMORY_CONTENT_REPOSITORY,
  type MemoryContentRepository,
} from '../../contents/application/memory-content.repository';
import {
  MEMORY_STORAGE_PORT,
  type MemoryStoragePort,
} from '../../contents/application/memory-storage.port';
import { MemoryPinUnlock } from '../../shared/pin-unlock/application/memory-pin-unlock.service';
import { MemoryCardTemplateReader } from '../../templates/application/memory-card-template.reader';
import { AR_FRAME_MATCHER, type ArFrameMatcher } from './ar-frame-matcher.port';
import {
  RING_DISPLAY_READER,
  type RingDisplayReader,
} from './ring-display-reader.port';

export const ArScanReason = {
  AR_FRAME_INVALID: 'AR_FRAME_INVALID',
  AR_FRAME_TOO_LARGE: 'AR_FRAME_TOO_LARGE',
  AR_SCAN_SESSION_NOT_FOUND: 'AR_SCAN_SESSION_NOT_FOUND',
  MEMORY_UNLOCK_REQUIRED: 'MEMORY_UNLOCK_REQUIRED',
} as const;

/**
 * AR scan (2026-12-11, Kiệt: every ring, no sign-in). A camera frame is compared with the AR
 * targets of ACTIVE cards that have a PIN; a match opens a 15-minute scan session. Contents are
 * only returned after the card's PIN (same 5-attempt lockout as every other unlock). Cards
 * without a PIN are never scan targets. The frame is never stored.
 */
@Injectable()
export class ScanMemoryArUseCase {
  constructor(
    @Inject(MEMORY_CARD_REPOSITORY)
    private readonly cards: MemoryCardRepository,
    @Inject(AR_FRAME_MATCHER) private readonly matcher: ArFrameMatcher,
    private readonly unlock: MemoryPinUnlock,
    @Inject(RING_DISPLAY_READER) private readonly rings: RingDisplayReader,
  ) {}

  async execute(request: ScanMemoryArRequest): Promise<ScanMemoryArResponse> {
    const frame = request.frame;
    if (!(frame instanceof Uint8Array) || frame.byteLength === 0) {
      throw new BadRequestException(ArScanReason.AR_FRAME_INVALID);
    }
    if (frame.byteLength > AR_FRAME_MAX_BYTES) {
      throw new BadRequestException(ArScanReason.AR_FRAME_TOO_LARGE);
    }
    const cards = await this.cards.listArScanTargets(AR_FRAME_MAX_TARGETS);
    const targets = cards.flatMap((card) =>
      card.arTargetAssetKey
        ? [{ id: card.id, arTargetAssetKey: card.arTargetAssetKey }]
        : [],
    );
    if (targets.length === 0) {
      return { matched: false, quad: [], frameWidth: 0, frameHeight: 0 };
    }
    const match = await this.matcher.match(frame, targets);
    const notMatched: ScanMemoryArResponse = {
      matched: false,
      quad: [],
      frameWidth: match.frameWidth,
      frameHeight: match.frameHeight,
    };
    const card = match.matched
      ? cards.find((candidate) => candidate.id === match.targetId)
      : undefined;
    if (card === undefined) {
      return notMatched;
    }
    // The ring's design is shown before the PIN (demo flow); the memory content is not.
    const [session, ring] = await Promise.all([
      this.unlock.openArScan(card.id),
      this.rings.read(card.ringItemId),
    ]);
    return {
      ...(ring ? { ring } : {}),
      matched: true,
      scanToken: session.scanToken,
      expiresAt: session.expiresAt.toISOString(),
      confidence: match.confidence,
      quad: match.quad,
      frameWidth: match.frameWidth,
      frameHeight: match.frameHeight,
    };
  }
}

@Injectable()
export class ArScanCardAccessUseCase {
  constructor(
    @Inject(MEMORY_CARD_REPOSITORY)
    private readonly cards: MemoryCardRepository,
    @Inject(MEMORY_CONTENT_REPOSITORY)
    private readonly contents: MemoryContentRepository,
    @Inject(MEMORY_STORAGE_PORT)
    private readonly storage: MemoryStoragePort,
    @Inject(AR_TARGET_SIGNER)
    private readonly arTargetSigner: ArTargetSigner,
    private readonly templateReader: MemoryCardTemplateReader,
    private readonly unlock: MemoryPinUnlock,
  ) {}

  async unlockContents(
    request: UnlockMemoryByArScanRequest,
  ): Promise<MemoryUnlockResponse> {
    const { card, scope } = await this.loadSession(request.scanToken);
    return this.unlock.issue(card, scope, request.pin);
  }

  async getContents(
    request: GetMemoryByArScanRequest,
  ): Promise<GetMemoryBySessionResponse> {
    const { card, scope } = await this.loadSession(request.scanToken);
    if (!card.pinHash) {
      // Only PIN cards are scan targets; a PIN that is gone never opens the card.
      throw new ForbiddenException(ArScanReason.MEMORY_UNLOCK_REQUIRED);
    }
    await this.unlock.require(card, scope, request.unlockToken);
    const raw = await this.contents.listContentsByCardId(card.id);
    const [items, template] = await Promise.all([
      mapContentsWithPresignedUrls(raw, this.storage),
      this.templateReader.forCard(card),
    ]);
    return withArTarget<GetMemoryBySessionResponse>(
      { cardId: card.id, status: card.status, items, template },
      card,
      this.arTargetSigner,
    );
  }

  private async loadSession(scanToken: string) {
    const session = await this.unlock.readArScan(scanToken);
    const card: MemoryCardRecord | undefined = session
      ? await this.cards.findById(session.cardId)
      : undefined;
    if (
      session === undefined ||
      card === undefined ||
      card.status !== 'ACTIVE' ||
      card.deletedAt !== undefined
    ) {
      throw new NotFoundException(ArScanReason.AR_SCAN_SESSION_NOT_FOUND);
    }
    return { card, scope: session.scope };
  }
}
