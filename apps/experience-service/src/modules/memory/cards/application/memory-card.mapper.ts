import type { ParsedVerifiedActor } from '@app/common';
import type {
  MemoryCardAccessRole,
  MemoryCardDetailResponse,
  MemoryCardStatus,
  MemoryCardSummary,
} from '@app/contracts';
import type {
  MemoryCardRecord,
  MemoryCardWithGrantsRecord,
} from './memory-card.repository';

export function isCardPinLocked(
  card: { readonly pinLockedUntil?: Date },
  now: Date = new Date(),
): boolean {
  return Boolean(card.pinLockedUntil) && card.pinLockedUntil! > now;
}

export function hasCardOwnerOrGrantAccess(
  card: MemoryCardWithGrantsRecord,
  actor: ParsedVerifiedActor,
  customerIdentityId: string,
): boolean {
  if (card.ownerCustomerIdentityId === customerIdentityId) {
    return true;
  }
  return card.accessGrants.some(
    (g) =>
      g.status === 'ACTIVE' &&
      actor.kind === 'USER' &&
      g.granteeUserId === actor.userId,
  );
}

/**
 * A SHARED summary goes to a grantee, so the owner's internal identity id and email are left
 * empty: the grantee needs neither to list or open the card.
 */
export function toMemoryCardSummary(
  card: MemoryCardRecord,
  now: Date = new Date(),
  accessRole: MemoryCardAccessRole = 'OWNER',
): MemoryCardSummary {
  const shared = accessRole === 'SHARED';
  return {
    id: card.id,
    ringItemId: card.ringItemId,
    ownerCustomerIdentityId: shared ? '' : card.ownerCustomerIdentityId,
    ownerEmail: shared ? '' : card.ownerEmail,
    status: card.status as MemoryCardStatus,
    hasPin: Boolean(card.pinHash),
    isLocked: isCardPinLocked(card, now),
    lockedUntil: card.pinLockedUntil?.toISOString(),
    activatedAt: card.activatedAt?.toISOString(),
    createdAt: card.createdAt.toISOString(),
    updatedAt: card.updatedAt.toISOString(),
    accessRole,
  };
}

export function toMemoryCardDetail(
  card: MemoryCardRecord,
  isOwner: boolean,
  now: Date = new Date(),
): MemoryCardDetailResponse {
  return {
    id: card.id,
    ringItemId: card.ringItemId,
    // A grantee (not the owner) never sees the owner's email, identity id or PIN attempt state.
    ownerCustomerIdentityId: isOwner ? card.ownerCustomerIdentityId : '',
    ownerEmail: isOwner ? card.ownerEmail : '',
    status: card.status as MemoryCardStatus,
    hasPin: Boolean(card.pinHash),
    isLocked: isCardPinLocked(card, now),
    pinFailedAttempts: isOwner ? card.pinFailedAttempts : 0,
    pinLockedUntil: isOwner ? card.pinLockedUntil?.toISOString() : undefined,
    activatedAt: card.activatedAt?.toISOString(),
    arTargetAssetKey: card.arTargetAssetKey,
    createdAt: card.createdAt.toISOString(),
    updatedAt: card.updatedAt.toISOString(),
    isOwner,
  };
}
