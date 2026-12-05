import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createHash,
  createHmac,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import { isUUID } from 'class-validator';
import type { PickupHandoverSessionResponse } from '@app/contracts';
import {
  ORDER_MILESTONES,
  type OrderMilestones,
} from '../../../shared/order-milestones/order-milestones.port';
import {
  CLAIM_RESOLUTION_REPOSITORY,
  type ClaimResolutionRepository,
} from '../../../after-sales/claims/application/claim-resolution.repository';
import { PICKUP_VERIFICATION_MS } from './pickup-handover.repository';
import {
  CLAIM_HANDBACK_REPOSITORY,
  type ClaimHandbackRepository,
  type ClaimHandbackSession,
} from './claim-handback.repository';

function uuid(value: string) {
  if (!isUUID(value))
    throw new BadRequestException('Invalid claim handback identifier');
  return value.toLowerCase();
}
function digest(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

@Injectable()
export class ClaimHandbackUseCases {
  constructor(
    @Inject(CLAIM_HANDBACK_REPOSITORY)
    private readonly repository: ClaimHandbackRepository,
    @Inject(CLAIM_RESOLUTION_REPOSITORY)
    private readonly claims: ClaimResolutionRepository,
    @Inject(ORDER_MILESTONES) private readonly orders: OrderMilestones,
    private readonly config: ConfigService,
  ) {}

  async create(id: string, expectedSessionId?: string, reason?: string) {
    const claim = await this.claims.getContext(uuid(id));
    if (claim.status !== 'READY_FOR_RETURN' || claim.holder !== 'STORE')
      throw new ConflictException('Claim is not ready for return');
    if (
      (expectedSessionId && !reason?.trim()) ||
      (!expectedSessionId && reason) ||
      (reason?.length ?? 0) > 1000
    ) {
      throw new BadRequestException(
        'Provide the previous session and a reason to reissue QR',
      );
    }
    const order = await this.orders.getContext(claim.orderId);
    if (
      order.ownerIdentityId !== claim.ownerIdentityId ||
      order.status !== 'COMPLETED' ||
      !order.recipientName
    ) {
      throw new ConflictException('Original order must be completed');
    }
    const expiresAt = new Date(
      Date.now() +
        this.config.getOrThrow<number>('operations.pickupQrTtlSeconds') * 1000,
    );
    const session = {
      id: randomUUID(),
      orderId: claim.orderId,
      claimId: claim.claimId,
      nonce: randomUUID(),
      expiresAt,
      status: 'CREATED',
      tokenHash: '',
    };
    session.tokenHash = digest(
      this.issue(session, claim.ownerIdentityId, claim.ringItemId),
    );
    return this.response(
      await this.repository.create(
        session,
        order.recipientName,
        expectedSessionId === undefined ? undefined : uuid(expectedSessionId),
        reason?.trim(),
      ),
    );
  }

  async get(sessionId: string, requester: string) {
    const session = await this.repository.find(uuid(sessionId));
    const claim = await this.claims.getContext(session.claimId);
    if (claim.ownerIdentityId !== requester)
      throw new NotFoundException('Claim handback not found');
    if (session.status !== 'CREATED' || session.expiresAt <= new Date())
      return this.response(session);
    if (claim.status !== 'READY_FOR_RETURN' || claim.holder !== 'STORE')
      throw new ConflictException('Claim is not ready for return');
    return {
      ...this.response(session),
      qrToken: this.issue(session, claim.ownerIdentityId, claim.ringItemId),
    };
  }

  async verify(sessionId: string, token: string, userId: string) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token))
      throw new BadRequestException('Invalid claim QR token format');
    const session = await this.repository.find(uuid(sessionId));
    const expected = Buffer.from(session.tokenHash, 'hex');
    const supplied = Buffer.from(digest(token), 'hex');
    if (
      expected.length !== supplied.length ||
      !timingSafeEqual(expected, supplied)
    )
      throw new ConflictException('Invalid claim QR token');
    return this.response(await this.repository.verify(session, userId));
  }

  async complete(
    sessionId: string,
    ringIds: string[],
    userId: string,
    notes?: string,
  ) {
    const session = await this.repository.find(uuid(sessionId));
    const claim = await this.claims.getContext(session.claimId);
    if (
      !Array.isArray(ringIds) ||
      ringIds.length !== 1 ||
      uuid(ringIds[0]) !== claim.ringItemId ||
      (notes?.length ?? 0) > 1000
    ) {
      throw new BadRequestException(
        'Confirm only the ring associated with this claim',
      );
    }
    return this.repository.complete(
      session,
      claim.ringItemId,
      userId,
      notes?.trim() || undefined,
    );
  }

  private issue(
    session: ClaimHandbackSession,
    ownerIdentityId: string,
    ringItemId: string,
  ) {
    const secret = this.config.get<string>('operations.pickupQrSecret');
    if (!secret)
      throw new ServiceUnavailableException('Pickup QR signing is unavailable');
    return createHmac('sha256', secret)
      .update(
        JSON.stringify([
          'AFTER_SALES_RETURN',
          session.id,
          session.claimId,
          session.orderId,
          ringItemId,
          ownerIdentityId,
          session.nonce,
          session.expiresAt.toISOString(),
        ]),
      )
      .digest('base64url');
  }

  private response(
    session: ClaimHandbackSession,
  ): PickupHandoverSessionResponse {
    return {
      sessionId: session.id,
      status:
        session.status === 'CREATED' && session.expiresAt <= new Date()
          ? 'EXPIRED'
          : session.status,
      expiresAt: session.expiresAt.toISOString(),
      verifiedAt: session.verifiedAt?.toISOString(),
      verificationExpiresAt: session.verifiedAt
        ? new Date(
            session.verifiedAt.getTime() + PICKUP_VERIFICATION_MS,
          ).toISOString()
        : undefined,
    };
  }
}
