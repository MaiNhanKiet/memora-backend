import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import type {
  ClaimInvitationRequest,
  ClaimInvitationResponse,
  GetMemoryBySessionResponse,
  ListSharedCardContentsRequest,
  UnlockSharedCardContentsRequest,
  VerifiedActor,
} from '@app/contracts';
import {
  AR_TARGET_SIGNER,
  withArTarget,
  type ArTargetSigner,
} from '../../cards/application/ar-target-signer.port';
import { toMemoryCardSummary } from '../../cards/application/memory-card.mapper';
import type { MemoryCardRecord } from '../../cards/application/memory-card.repository';
import { mapContentsWithPresignedUrls } from '../../contents/application/memory-content.mapper';
import {
  MEMORY_CONTENT_REPOSITORY,
  type MemoryContentRepository,
} from '../../contents/application/memory-content.repository';
import {
  MEMORY_STORAGE_PORT,
  type MemoryStoragePort,
} from '../../contents/application/memory-storage.port';
import {
  MemoryPinUnlock,
  type MemoryUnlockScope,
} from '../../shared/pin-unlock/application/memory-pin-unlock.service';
import {
  MEMORY_ACCOUNT_EMAIL,
  type MemoryAccountEmail,
} from './memory-account-email.port';
import {
  MEMORY_GRANT_REPOSITORY,
  type MemoryAccessGrantRecord,
  type MemoryGrantRepository,
} from './memory-grant.repository';
import {
  hashInvitationToken,
  INVITATION_ERRORS,
} from './memory-grant.use-cases';
import { MemoryCardTemplateReader } from '../../templates/application/memory-card-template.reader';

export const INVITATION_EMAIL_MISMATCH = 'INVITATION_EMAIL_MISMATCH';
export const INVITATION_ALREADY_CLAIMED = 'INVITATION_ALREADY_CLAIMED';
export const INVITATION_OWNER_CANNOT_CLAIM = 'INVITATION_OWNER_CANNOT_CLAIM';
export const MEMORY_SHARED_CARD_NOT_FOUND = 'MEMORY_SHARED_CARD_NOT_FOUND';

function isCardUsable(card: MemoryCardRecord | undefined): boolean {
  return Boolean(
    card && card.status === 'ACTIVE' && card.deletedAt === undefined,
  );
}

/**
 * Links an invitation to the signed-in account whose verified email is the invited email.
 * Idempotent for the same account. Works for a PENDING invitation that has not expired, and for
 * one already accepted on the web (ACTIVE, not linked to an account yet).
 */
@Injectable()
export class ClaimInvitationUseCase {
  constructor(
    @Inject(MEMORY_GRANT_REPOSITORY)
    private readonly grantRepository: MemoryGrantRepository,
    @Inject(MEMORY_ACCOUNT_EMAIL)
    private readonly accountEmail: MemoryAccountEmail,
  ) {}

  async execute(
    request: ClaimInvitationRequest,
  ): Promise<ClaimInvitationResponse> {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    if (!request.invitationToken || request.invitationToken.trim() === '') {
      throw new BadRequestException(INVITATION_ERRORS.tokenRequired);
    }

    const tokenHash = hashInvitationToken(request.invitationToken);
    const grant = await this.grantRepository.findByTokenHash(tokenHash);
    if (!grant) throw new NotFoundException(INVITATION_ERRORS.notFound);
    if (grant.status === 'REVOKED') {
      throw new ForbiddenException(INVITATION_ERRORS.revoked);
    }
    const card = grant.card;
    if (!card || !isCardUsable(card)) {
      throw new ForbiddenException(INVITATION_ERRORS.cardInactive);
    }
    if (grant.status === 'ACTIVE' && grant.granteeUserId === actor.userId) {
      return this.result(grant, card);
    }
    if (card.ownerCustomerIdentityId === actor.customerIdentityId) {
      throw new ForbiddenException(INVITATION_OWNER_CANNOT_CLAIM);
    }
    const expectedStatus = grant.status;
    if (expectedStatus !== 'PENDING' && expectedStatus !== 'ACTIVE') {
      if (expectedStatus === 'EXPIRED') {
        throw new BadRequestException(INVITATION_ERRORS.expired);
      }
      throw new ForbiddenException(INVITATION_ERRORS.noLongerUsable);
    }
    if (
      expectedStatus === 'PENDING' &&
      (!grant.inviteExpiresAt || grant.inviteExpiresAt.getTime() <= Date.now())
    ) {
      throw new BadRequestException(INVITATION_ERRORS.expired);
    }

    const email = await this.accountEmail.verifiedEmail(actor.userId);
    if (!email || email !== grant.granteeEmail.trim().toLowerCase()) {
      throw new ForbiddenException(INVITATION_EMAIL_MISMATCH);
    }
    if (card.ownerEmail.trim().toLowerCase() === email) {
      throw new ForbiddenException(INVITATION_OWNER_CANNOT_CLAIM);
    }
    if (grant.granteeUserId) {
      throw new ConflictException(INVITATION_ALREADY_CLAIMED);
    }

    const linked = await this.grantRepository.linkToAccount({
      grantId: grant.id,
      tokenHash,
      granteeUserId: actor.userId,
      expectedStatus,
      acceptedAt: grant.acceptedAt ?? new Date(),
    });
    if (linked) return this.result(linked, card);

    // Lost a race: another request linked, revoked or expired the grant in between.
    const current = await this.grantRepository.findByTokenHash(tokenHash);
    if (
      current?.status === 'ACTIVE' &&
      current.granteeUserId === actor.userId
    ) {
      return this.result(current, card);
    }
    if (current?.status === 'REVOKED') {
      throw new ForbiddenException(INVITATION_ERRORS.revoked);
    }
    if (current?.granteeUserId) {
      throw new ConflictException(INVITATION_ALREADY_CLAIMED);
    }
    throw new ForbiddenException(INVITATION_ERRORS.noLongerUsable);
  }

  private result(
    grant: MemoryAccessGrantRecord,
    card: MemoryCardRecord,
  ): ClaimInvitationResponse {
    return {
      grantId: grant.id,
      card: toMemoryCardSummary(card, new Date(), 'SHARED'),
    };
  }
}

/**
 * The app view of a card shared with the signed-in account: PIN unlock and contents, bound to
 * the ACTIVE grant linked to the caller. A revoked grant is not found on the next call.
 */
@Injectable()
export class SharedCardAccessUseCase {
  constructor(
    @Inject(MEMORY_GRANT_REPOSITORY)
    private readonly grantRepository: MemoryGrantRepository,
    @Inject(MEMORY_CONTENT_REPOSITORY)
    private readonly contentRepository: MemoryContentRepository,
    @Inject(MEMORY_STORAGE_PORT)
    private readonly storagePort: MemoryStoragePort,
    private readonly unlock: MemoryPinUnlock,
    @Inject(AR_TARGET_SIGNER)
    private readonly arTargetSigner: ArTargetSigner,
    private readonly templateReader: MemoryCardTemplateReader,
  ) {}

  async unlockContents(request: UnlockSharedCardContentsRequest) {
    const { card, scope } = await this.loadLinkedGrant(
      request.actor,
      request.cardId,
    );
    return this.unlock.issue(card, scope, request.pin);
  }

  async listContents(
    request: ListSharedCardContentsRequest,
  ): Promise<GetMemoryBySessionResponse> {
    const { card, scope } = await this.loadLinkedGrant(
      request.actor,
      request.cardId,
    );
    await this.unlock.require(card, scope, request.unlockToken);

    if (!(await this.grantRepository.updateLastAccessed(scope.grantId))) {
      throw new NotFoundException(MEMORY_SHARED_CARD_NOT_FOUND);
    }

    const rawContents = await this.contentRepository.listContentsByCardId(
      card.id,
    );
    const [items, template] = await Promise.all([
      mapContentsWithPresignedUrls(rawContents, this.storagePort),
      this.templateReader.forCard(card.templateId),
    ]);
    return withArTarget<GetMemoryBySessionResponse>(
      { cardId: card.id, status: card.status, items, template },
      card,
      this.arTargetSigner,
    );
  }

  private async loadLinkedGrant(actorInput: VerifiedActor, cardId: string) {
    const actor = requireUserActor(parseVerifiedActor(actorInput));
    if (!isUUID(cardId)) {
      throw new BadRequestException('Memory card id is invalid');
    }
    const grant = await this.grantRepository.findLinkedGrant(
      cardId,
      actor.userId,
    );
    if (!grant || !grant.card || !isCardUsable(grant.card)) {
      throw new NotFoundException(MEMORY_SHARED_CARD_NOT_FOUND);
    }
    const scope: Extract<MemoryUnlockScope, { kind: 'ACCOUNT_GRANT' }> = {
      kind: 'ACCOUNT_GRANT',
      grantId: grant.id,
      userId: actor.userId,
    };
    return { card: grant.card, scope };
  }
}
