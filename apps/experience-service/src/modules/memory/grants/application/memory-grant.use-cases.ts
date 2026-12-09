import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isUUID } from 'class-validator';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { parseVerifiedActor, requireCustomerIdentity } from '@app/common';
import type {
  CreateAccessGrantRequest,
  CreateAccessGrantResponse,
  GetMemoryBySessionRequest,
  GetMemoryBySessionResponse,
  ListAccessGrantsRequest,
  ListAccessGrantsResponse,
  RedeemInvitationRequest,
  RedeemInvitationResponse,
  RequestInvitationChallengeRequest,
  RevokeAccessGrantRequest,
  RevokeAccessGrantResponse,
  UnlockMemoryBySessionRequest,
} from '@app/contracts';
import { EnqueueNotificationUseCase } from '../../../platform/notifications/application/enqueue-notification.use-case';
import {
  MEMORY_CARD_REPOSITORY,
  type MemoryCardRepository,
  type MemoryCardWithGrantsRecord,
} from '../../cards/application/memory-card.repository';
import { MemoryPinUnlock } from '../../shared/pin-unlock/application/memory-pin-unlock.service';
import {
  AR_TARGET_SIGNER,
  withArTarget,
  type ArTargetSigner,
} from '../../cards/application/ar-target-signer.port';
import {
  MEMORY_PIN_RESET_OTP,
  type MemoryPinResetOtp,
} from '../../cards/application/memory-pin-reset-otp.port';
import { mapContentsWithPresignedUrls } from '../../contents/application/memory-content.mapper';
import {
  MEMORY_CONTENT_REPOSITORY,
  type MemoryContentRepository,
} from '../../contents/application/memory-content.repository';
import {
  MEMORY_STORAGE_PORT,
  type MemoryStoragePort,
} from '../../contents/application/memory-storage.port';
import { toAccessGrantItem } from './memory-grant.mapper';
import {
  MEMORY_GRANT_REPOSITORY,
  type MemoryGrantRepository,
} from './memory-grant.repository';
import { MemoryCardTemplateReader } from '../../templates/application/memory-card-template.reader';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Invitation errors shared by the web redeem flow and the account claim flow. */
export const INVITATION_ERRORS = {
  tokenRequired: 'Mã mời không được để trống',
  notFound: 'Lời mời không tồn tại hoặc đã bị thu hồi',
  revoked: 'Lời mời này đã bị chủ sở hữu thu hồi',
  used: 'Lời mời này đã được sử dụng',
  cardInactive: 'Thẻ ký ức không còn hoạt động',
  expired: 'Lời mời này đã hết hạn sử dụng',
  noLongerUsable: 'Lời mời không còn có thể sử dụng',
} as const;

export function hashInvitationToken(invitationToken: string): string {
  return createHash('sha256').update(invitationToken.trim()).digest('hex');
}

async function requireOwnedCard(
  cardRepository: MemoryCardRepository,
  cardId: string,
  customerIdentityId: string,
  forbiddenMessage: string,
): Promise<MemoryCardWithGrantsRecord> {
  const card = await cardRepository.findById(cardId);
  if (!card) {
    throw new NotFoundException('Memory card not found');
  }
  if (card.ownerCustomerIdentityId !== customerIdentityId) {
    throw new ForbiddenException(forbiddenMessage);
  }
  return card;
}

@Injectable()
export class CreateAccessGrantUseCase {
  constructor(
    @Inject(MEMORY_GRANT_REPOSITORY)
    private readonly grantRepository: MemoryGrantRepository,
    @Inject(MEMORY_CARD_REPOSITORY)
    private readonly cardRepository: MemoryCardRepository,
    private readonly notifications: EnqueueNotificationUseCase,
    private readonly config: ConfigService,
  ) {}

  async execute(
    request: CreateAccessGrantRequest,
  ): Promise<CreateAccessGrantResponse> {
    const actor = parseVerifiedActor(request.actor);
    const customerIdentityId = requireCustomerIdentity(actor);

    const card = await requireOwnedCard(
      this.cardRepository,
      request.cardId,
      customerIdentityId,
      'Only the card owner can invite viewers to this card',
    );
    if (card.status !== 'ACTIVE') {
      throw new ConflictException(
        'Memory card must be ACTIVE to invite viewers',
      );
    }

    if (!EMAIL_REGEX.test(request.granteeEmail)) {
      throw new BadRequestException('Email người nhận không hợp lệ');
    }
    const webBase = this.config.get<string>(
      'experience.notificationWebBaseUrl',
    );
    if (!webBase)
      throw new ServiceUnavailableException(
        'Memory invitation links are unavailable',
      );

    const ttlDays = request.ttlDays ?? 7;
    if (!Number.isInteger(ttlDays) || ttlDays < 1 || ttlDays > 30) {
      throw new BadRequestException('Thời hạn lời mời phải từ 1 đến 30 ngày');
    }
    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);

    const grant = await this.grantRepository.createGrant({
      memoryCardId: card.id,
      ownerCustomerIdentityId: customerIdentityId,
      granteeEmail: request.granteeEmail,
      invitationTokenHash: tokenHash,
      inviteExpiresAt: expiresAt,
    });
    if (!grant) {
      throw new ConflictException(
        'Memory card changed before the invitation was created',
      );
    }

    const actionPath = `/memory/redeem?token=${rawToken}`;
    const inviteUrl = new URL(actionPath, webBase).toString();
    await this.notifications.execute({
      notificationType: 'MEMORY_INVITATION',
      dedupeKey: `memory-invitation:${grant.id}`,
      recipientEmail: grant.granteeEmail,
      referenceType: 'MEMORY_ACCESS_GRANT',
      referenceId: grant.id,
      variables: {
        inviterName: 'Chủ thẻ',
        ringLabel: 'đã chia sẻ',
        actionPath,
      },
    });

    return {
      grantId: grant.id,
      memoryCardId: card.id,
      granteeEmail: grant.granteeEmail,
      invitationToken: rawToken,
      inviteUrl,
      expiresAt: expiresAt.toISOString(),
    };
  }
}

@Injectable()
export class ListAccessGrantsUseCase {
  constructor(
    @Inject(MEMORY_GRANT_REPOSITORY)
    private readonly grantRepository: MemoryGrantRepository,
    @Inject(MEMORY_CARD_REPOSITORY)
    private readonly cardRepository: MemoryCardRepository,
  ) {}

  async execute(
    request: ListAccessGrantsRequest,
  ): Promise<ListAccessGrantsResponse> {
    const actor = parseVerifiedActor(request.actor);
    const customerIdentityId = requireCustomerIdentity(actor);

    const card = await requireOwnedCard(
      this.cardRepository,
      request.cardId,
      customerIdentityId,
      'Only the card owner can view access grants',
    );

    const grants = await this.grantRepository.listGrantsByCardId(card.id);
    return {
      items: grants.map(toAccessGrantItem),
    };
  }
}

@Injectable()
export class RevokeAccessGrantUseCase {
  constructor(
    @Inject(MEMORY_GRANT_REPOSITORY)
    private readonly grantRepository: MemoryGrantRepository,
    @Inject(MEMORY_CARD_REPOSITORY)
    private readonly cardRepository: MemoryCardRepository,
  ) {}

  async execute(
    request: RevokeAccessGrantRequest,
  ): Promise<RevokeAccessGrantResponse> {
    const actor = parseVerifiedActor(request.actor);
    const customerIdentityId = requireCustomerIdentity(actor);

    const card = await requireOwnedCard(
      this.cardRepository,
      request.cardId,
      customerIdentityId,
      'Only the card owner can revoke access grants',
    );

    const grant = await this.grantRepository.findGrantById(request.grantId);
    if (!grant || grant.memoryCardId !== card.id) {
      throw new NotFoundException('Access grant not found for this card');
    }

    const revokerUserId = actor.kind === 'USER' ? actor.userId : undefined;
    await this.grantRepository.revokeGrant(grant.id, revokerUserId);

    return {
      success: true,
      message: 'Thu hồi quyền truy cập thành công',
    };
  }
}

@Injectable()
export class RedeemInvitationUseCase {
  constructor(
    @Inject(MEMORY_GRANT_REPOSITORY)
    private readonly grantRepository: MemoryGrantRepository,
    @Inject(MEMORY_PIN_RESET_OTP)
    private readonly otp: MemoryPinResetOtp,
  ) {}

  async requestChallenge(request: RequestInvitationChallengeRequest) {
    const { grant, tokenHash } = await this.loadInvitation(
      request.invitationToken,
    );
    return this.otp.issueInvitation({
      grantId: grant.id,
      granteeEmail: grant.granteeEmail,
      invitationHash: tokenHash,
    });
  }

  async execute(
    request: RedeemInvitationRequest,
  ): Promise<RedeemInvitationResponse> {
    const { grant, tokenHash } = await this.loadInvitation(
      request.invitationToken,
    );
    if (!isUUID(request.challengeId) || !/^\d{6}$/.test(request.otp)) {
      throw new BadRequestException(
        'Invalid Memory invitation verification code',
      );
    }
    await this.otp.consumeInvitation({
      invitation: {
        grantId: grant.id,
        granteeEmail: grant.granteeEmail,
        invitationHash: tokenHash,
      },
      challengeId: request.challengeId,
      otp: request.otp,
    });
    const accessSessionId = randomUUID();
    const sessionHash = createHash('sha256')
      .update(accessSessionId)
      .digest('hex');
    const updatedGrant = await this.grantRepository.markAccepted(
      grant.id,
      tokenHash,
      sessionHash,
    );
    if (!updatedGrant)
      throw new ForbiddenException(INVITATION_ERRORS.noLongerUsable);

    return {
      accessSessionId,
      memoryCardId: updatedGrant.memoryCardId,
      requiresPin: Boolean(grant.card?.pinHash),
    };
  }

  private async loadInvitation(invitationToken: string) {
    if (!invitationToken || invitationToken.trim().length === 0) {
      throw new BadRequestException(INVITATION_ERRORS.tokenRequired);
    }

    const tokenHash = hashInvitationToken(invitationToken);
    const grant = await this.grantRepository.findByTokenHash(tokenHash);
    if (!grant) {
      throw new NotFoundException(INVITATION_ERRORS.notFound);
    }

    if (grant.status === 'REVOKED') {
      throw new ForbiddenException(INVITATION_ERRORS.revoked);
    }

    if (grant.status !== 'PENDING') {
      throw new ForbiddenException(INVITATION_ERRORS.used);
    }
    if (
      !grant.card ||
      grant.card.status !== 'ACTIVE' ||
      grant.card.deletedAt !== undefined
    ) {
      throw new ForbiddenException(INVITATION_ERRORS.cardInactive);
    }

    if (
      !grant.inviteExpiresAt ||
      grant.inviteExpiresAt.getTime() <= Date.now()
    ) {
      throw new BadRequestException(INVITATION_ERRORS.expired);
    }

    return { grant, tokenHash };
  }
}

@Injectable()
export class GetMemoryBySessionUseCase {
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

  async execute(
    request: GetMemoryBySessionRequest,
  ): Promise<GetMemoryBySessionResponse> {
    const { card, scope } = await this.loadSession(request.accessSessionId);
    await this.unlock.require(card, scope, request.unlockToken);

    if (!(await this.grantRepository.updateLastAccessed(scope.grantId))) {
      throw new ForbiddenException('Quyền truy cập đã bị chủ sở hữu thu hồi');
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

  async unlockContents(request: UnlockMemoryBySessionRequest) {
    const { card, scope } = await this.loadSession(request.accessSessionId);
    return this.unlock.issue(card, scope, request.pin);
  }

  private async loadSession(accessSessionId: string) {
    if (!accessSessionId) {
      throw new BadRequestException('Mã phiên truy cập không hợp lệ');
    }
    const sessionHash = createHash('sha256')
      .update(accessSessionId)
      .digest('hex');
    const grant = await this.grantRepository.findSessionByHash(sessionHash);
    if (!grant) throw new NotFoundException('Phiên truy cập không tồn tại');
    if (grant.status !== 'ACTIVE') {
      throw new ForbiddenException(
        `Quyền truy cập không hợp lệ (trạng thái: ${grant.status})`,
      );
    }
    if (
      !grant.card ||
      grant.card.status !== 'ACTIVE' ||
      grant.card.deletedAt !== undefined
    ) {
      throw new NotFoundException('Thẻ ký ức không còn hoạt động');
    }
    return {
      card: grant.card,
      scope: { kind: 'GRANT' as const, grantId: grant.id, sessionHash },
    };
  }
}
