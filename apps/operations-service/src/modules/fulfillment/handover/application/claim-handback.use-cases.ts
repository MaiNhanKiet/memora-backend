import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isUUID } from 'class-validator';
import { randomUUID } from 'node:crypto';
import type {
  ClaimHandbackSessionResponse,
  CreateClaimHandbackSessionRequest,
  PickupHandoverSessionResponse,
  StaffClaimHandbackSession,
} from '@app/contracts';
import { currentHolder } from '../../../after-sales/claims/domain/claim-policy';
import {
  CLAIM_HANDBACK_REPOSITORY,
  type ClaimHandbackContext,
  type ClaimHandbackRepository,
  type ClaimHandbackSession,
} from './claim-handback.repository';
import { hashQrToken, issueQrToken, matchesQrToken } from './handover-qr-token';
import { PICKUP_VERIFICATION_MS } from './pickup-handover.repository';

/**
 * Handing a repaired ring back at the Store (AFTER-024) and the claim branch of FULFI-002/003/004.
 * It never touches the sales order: no Commerce call, no order status change.
 */
@Injectable()
export class ClaimHandbackUseCases {
  constructor(
    @Inject(CLAIM_HANDBACK_REPOSITORY)
    private readonly repository: ClaimHandbackRepository,
    private readonly config: ConfigService,
  ) {}

  async create(
    request: CreateClaimHandbackSessionRequest,
    staffUserId: string,
  ): Promise<ClaimHandbackSessionResponse> {
    const claimId = this.uuid(request.claimId);
    const requestId = this.uuid(request.requestId, '4');
    const recipientName = request.recipientName?.trim();
    if (!recipientName || recipientName.length > 150) {
      throw new BadRequestException('Invalid recipient name');
    }
    const context = await this.repository.getContext(claimId);
    this.assertReady(context);
    const ttlSeconds = this.config.getOrThrow<number>(
      'operations.pickupQrTtlSeconds',
    );
    const draft = {
      id: requestId,
      claimId,
      orderId: context.orderId,
      status: 'CREATED',
      expiresAt: new Date(Date.now() + ttlSeconds * 1000),
      nonce: randomUUID(),
      tokenHash: '',
    };
    const session = await this.repository.create(
      {
        ...draft,
        tokenHash: hashQrToken(this.issueToken(draft, context)),
      },
      recipientName,
      staffUserId,
      (current) => this.assertReady(current),
    );
    return {
      sessionId: session.id,
      claimId,
      status: session.status,
      expiresAt: session.expiresAt.toISOString(),
    };
  }

  /** AFTER-025: the claim requester reads the active session. 404 for anyone else or without a session. */
  async getOwnActive(
    claimId: string,
    customerIdentityId: string,
  ): Promise<PickupHandoverSessionResponse> {
    const id = this.uuid(claimId);
    const context = await this.repository.getContext(id);
    if (context.requesterIdentityId !== customerIdentityId.toLowerCase()) {
      throw new NotFoundException('Claim not found');
    }
    const session = await this.repository.findActiveSession(id);
    if (!session) throw new NotFoundException('Handback session not found');
    return this.get(session, customerIdentityId);
  }

  /** AFTER-024 staff read: the latest session of the claim without the QR token. 404 when none. */
  async getLatest(claimId: string): Promise<StaffClaimHandbackSession> {
    const id = this.uuid(claimId);
    await this.repository.getContext(id);
    const session = await this.repository.findLatestSession(id);
    if (!session) throw new NotFoundException('Handback session not found');
    return {
      sessionId: session.id,
      claimId: id,
      status: session.status,
      expiresAt: session.expiresAt.toISOString(),
      verifiedAt: session.verifiedAt?.toISOString(),
      completedAt: session.completedAt?.toISOString(),
    };
  }

  find(sessionId: string): Promise<ClaimHandbackSession | null> {
    return this.repository.findSession(sessionId);
  }

  /** FULFI-002: only the claim requester reads the session; the live QR is issued while it is CREATED. */
  async get(
    session: ClaimHandbackSession,
    customerIdentityId: string,
  ): Promise<PickupHandoverSessionResponse> {
    const context = await this.repository.getContext(session.claimId);
    if (context.requesterIdentityId !== customerIdentityId.toLowerCase()) {
      throw new NotFoundException('Pickup not found');
    }
    const response = this.toResponse(session);
    if (session.status !== 'CREATED') return response;
    this.assertReady(context);
    const token = this.issueToken(session, context);
    if (!matchesQrToken(token, session.tokenHash)) {
      throw new ConflictException('Pickup QR no longer matches this claim');
    }
    return { ...response, qrToken: token };
  }

  async verify(
    session: ClaimHandbackSession,
    token: string,
    actorId: string,
  ): Promise<PickupHandoverSessionResponse> {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
      throw new BadRequestException('Invalid pickup QR token format');
    }
    if (session.status !== 'CREATED') {
      throw new ConflictException('Pickup QR is expired or already used');
    }
    const context = await this.repository.getContext(session.claimId);
    this.assertReady(context);
    if (
      !matchesQrToken(token, session.tokenHash) ||
      !matchesQrToken(this.issueToken(session, context), session.tokenHash)
    ) {
      throw new ConflictException('Pickup QR is invalid for this session');
    }
    return this.toResponse(await this.repository.verify(session, actorId));
  }

  async complete(
    session: ClaimHandbackSession,
    ringItemIds: string[],
    actorId: string,
    notes?: string,
  ) {
    if (
      !Array.isArray(ringItemIds) ||
      ringItemIds.length !== 1 ||
      (notes?.length ?? 0) > 1000
    ) {
      throw new BadRequestException('Invalid pickup receipt details');
    }
    const context = await this.repository.getContext(session.claimId);
    if (context.ringItemId !== this.uuid(ringItemIds[0])) {
      throw new ConflictException(
        'Only the ring of the claim can be handed back',
      );
    }
    if (session.status !== 'VERIFIED' && session.status !== 'COMPLETED') {
      throw new ConflictException(
        'Pickup session must be verified for the current claim',
      );
    }
    const receipt = await this.repository.complete(
      session,
      actorId,
      notes?.trim() || undefined,
      (current) => this.assertReady(current),
    );
    return {
      handoverId: receipt.id,
      completedAt: receipt.completedAt.toISOString(),
      // The sales order was COMPLETED when the claim was accepted and stays so.
      orderStatus: 'COMPLETED',
      claimId: session.claimId,
    };
  }

  private assertReady(context: ClaimHandbackContext) {
    if (
      context.status !== 'READY_FOR_RETURN' ||
      currentHolder(context.latestHolderType) !== 'STORE'
    ) {
      throw new ConflictException('CLAIM_NOT_READY_FOR_RETURN');
    }
  }

  private issueToken(
    session: Pick<
      ClaimHandbackSession,
      'id' | 'claimId' | 'orderId' | 'nonce' | 'expiresAt'
    >,
    context: ClaimHandbackContext,
  ): string {
    const secret = this.config.get<string>('operations.pickupQrSecret');
    if (!secret) {
      throw new ServiceUnavailableException('Pickup QR signing is unavailable');
    }
    return issueQrToken(secret, [
      session.orderId,
      session.id,
      context.requesterIdentityId,
      session.claimId,
      context.ringItemId,
      session.nonce,
      session.expiresAt.toISOString(),
    ]);
  }

  private toResponse(
    session: ClaimHandbackSession,
  ): PickupHandoverSessionResponse {
    return {
      sessionId: session.id,
      status: session.status,
      expiresAt: session.expiresAt.toISOString(),
      verifiedAt: session.verifiedAt?.toISOString(),
      verificationExpiresAt: session.verifiedAt
        ? new Date(
            session.verifiedAt.getTime() + PICKUP_VERIFICATION_MS,
          ).toISOString()
        : undefined,
      claimId: session.claimId,
    };
  }

  private uuid(id: string, version?: '4'): string {
    if (!isUUID(id, version)) {
      throw new BadRequestException('Claim resource id must be a UUID');
    }
    return id.toLowerCase();
  }
}
