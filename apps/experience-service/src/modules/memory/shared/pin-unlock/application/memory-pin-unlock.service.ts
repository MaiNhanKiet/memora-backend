import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import {
  MEMORY_CARD_REPOSITORY,
  type MemoryCardRecord,
  type MemoryCardRepository,
} from '../../../cards/application/memory-card.repository';
import { PinHasher } from '../../../cards/application/pin-hasher';
import {
  assertValidPinFormat,
  verifyCardPinWithLockout,
} from '../../../cards/application/pin-policy';

const UNLOCK_TTL_SECONDS = 15 * 60;
const TOKEN_PATTERN = /^[a-f0-9]{64}$/;
/** AR scan sessions live as long as an unlock; stored apart from unlock tokens. */
export const AR_SCAN_TTL_SECONDS = 15 * 60;
const AR_SCAN_KEY = 'ar-scan:';
const AR_SCAN_VALUE = 'AR_SCAN:';

export const MEMORY_UNLOCK_STORE = Symbol('MEMORY_UNLOCK_STORE');

export interface MemoryUnlockStore {
  save(
    tokenHash: string,
    binding: string,
    expiresInSeconds: number,
  ): Promise<void>;
  read(tokenHash: string): Promise<string | null>;
}

export type MemoryUnlockScope =
  | {
      readonly kind: 'OWNER';
      readonly userId: string;
      readonly customerIdentityId: string;
    }
  | {
      readonly kind: 'GRANT';
      readonly grantId: string;
      readonly sessionHash: string;
    }
  | {
      /** A grant linked to a signed-in account (app); no web access session. */
      readonly kind: 'ACCOUNT_GRANT';
      readonly grantId: string;
      readonly userId: string;
    }
  | {
      /** AR scan session (2026-12-11): anyone who scanned the ring; the PIN still applies. */
      readonly kind: 'AR_SCAN';
      readonly scanHash: string;
    };

function hash(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

function binding(card: MemoryCardRecord, scope: MemoryUnlockScope): string {
  const subject =
    scope.kind === 'OWNER'
      ? [scope.userId, scope.customerIdentityId]
      : scope.kind === 'GRANT'
        ? [scope.grantId, scope.sessionHash]
        : scope.kind === 'AR_SCAN'
          ? [scope.scanHash]
          : [scope.grantId, scope.userId];
  return hash(JSON.stringify([card.id, scope.kind, ...subject, card.pinHash]));
}

@Injectable()
export class MemoryPinUnlock {
  constructor(
    @Inject(MEMORY_UNLOCK_STORE)
    private readonly store: MemoryUnlockStore,
    @Inject(MEMORY_CARD_REPOSITORY)
    private readonly cards: MemoryCardRepository,
    private readonly pinHasher: PinHasher,
  ) {}

  async issue(card: MemoryCardRecord, scope: MemoryUnlockScope, pin: string) {
    if (card.status !== 'ACTIVE' || !card.pinHash) {
      throw new ConflictException(
        'An active Memory card with a PIN is required',
      );
    }
    assertValidPinFormat(pin, 'PIN must be 4 to 6 numeric digits');
    await verifyCardPinWithLockout({
      cardId: card.id,
      pinHash: card.pinHash,
      pinLockedUntil: card.pinLockedUntil,
      inputPin: pin,
      missingPinMessage: 'Mã PIN là bắt buộc để mở khóa nội dung thẻ',
      lockedMessage: (minutes) =>
        `Thẻ đang bị tạm khóa. Vui lòng thử lại sau ${minutes} phút.`,
      wrongPinMessages: {
        locked:
          'Mã PIN không chính xác. Thẻ đã bị khóa 15 phút do nhập sai 5 lần.',
        remaining: (left) => `Mã PIN không chính xác. Bạn còn ${left} lần thử.`,
      },
      pinHasher: this.pinHasher,
      cardRepository: this.cards,
    });

    const token = randomBytes(32).toString('hex');
    await this.store.save(
      hash(token),
      binding(card, scope),
      UNLOCK_TTL_SECONDS,
    );
    return { unlockToken: token, expiresInSeconds: UNLOCK_TTL_SECONDS };
  }

  /** Opens an AR scan session for a card the scanner recognised; the token is shown once. */
  async openArScan(cardId: string) {
    const token = randomBytes(32).toString('hex');
    await this.store.save(
      hash(AR_SCAN_KEY + token),
      AR_SCAN_VALUE + cardId,
      AR_SCAN_TTL_SECONDS,
    );
    return {
      scanToken: token,
      expiresAt: new Date(Date.now() + AR_SCAN_TTL_SECONDS * 1000),
    };
  }

  /** The card and unlock scope of a live AR scan session, or undefined. */
  async readArScan(token: string | undefined) {
    if (!token || !TOKEN_PATTERN.test(token)) return undefined;
    const scanHash = hash(AR_SCAN_KEY + token);
    const value = await this.store.read(scanHash);
    if (!value?.startsWith(AR_SCAN_VALUE)) return undefined;
    return {
      cardId: value.slice(AR_SCAN_VALUE.length),
      scope: { kind: 'AR_SCAN' as const, scanHash },
    };
  }

  async require(
    card: MemoryCardRecord,
    scope: MemoryUnlockScope,
    token?: string,
  ) {
    if (!card.pinHash) return;
    if (card.status !== 'ACTIVE' || !token || !TOKEN_PATTERN.test(token)) {
      throw new ForbiddenException('MEMORY_UNLOCK_REQUIRED');
    }
    if ((await this.store.read(hash(token))) !== binding(card, scope)) {
      throw new ForbiddenException('MEMORY_UNLOCK_REQUIRED');
    }
  }
}
