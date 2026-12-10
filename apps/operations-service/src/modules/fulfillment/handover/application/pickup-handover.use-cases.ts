import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isUUID } from 'class-validator';
import {
  createHash,
  createHmac,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import type {
  GetPickupOrderContextResponse,
  IssueDeliveryQrReissueChallengeRequest,
  PickupHandoverSessionDetail,
  ListPickupHandoverSessionsResponse,
  PickupHandoverSessionResponse,
  GetPickupHandoverStatusResponse,
  ReissueDeliveryQrRequest,
} from '@app/contracts';
import {
  ORDER_MILESTONES,
  type OrderMilestones,
} from '../../../shared/order-milestones/order-milestones.port';
import {
  PICKUP_APPOINTMENTS,
  type PickupAppointmentRepository,
} from '../../appointments/application/pickup-appointment.repository';
import { PickupCalendar } from '../../appointments/application/pickup-calendar';
import { DeliveryAppointmentUseCases } from '../../appointments/application/delivery-appointment.use-cases';
import { DeliveryHandoverUseCases } from '../../delivery/application/delivery-handover.use-cases';
import {
  DELIVERY_QR_OTP,
  type DeliveryQrOtp,
} from '../../delivery/application/delivery-qr-otp.port';
import { MaintenanceUseCases } from '../../../after-sales/maintenance/application/maintenance.use-cases';
import { FinalQcUseCases } from '../../../production/final-qc/application/final-qc.use-cases';
import { GetFullOrderHandoverUseCase } from './get-full-order-handover.use-case';
import { ClaimHandbackUseCases } from './claim-handback.use-cases';
import {
  PICKUP_HANDOVER_REPOSITORY,
  PICKUP_VERIFICATION_MS,
  isPickupSessionReplaceable,
  type PickupHandoverRepository,
  type PickupSession,
} from './pickup-handover.repository';

@Injectable()
export class PickupHandoverUseCases {
  private readonly logger = new Logger(PickupHandoverUseCases.name);
  constructor(
    @Inject(PICKUP_HANDOVER_REPOSITORY)
    private readonly repository: PickupHandoverRepository,
    @Inject(ORDER_MILESTONES) private readonly orders: OrderMilestones,
    private readonly finalQc: FinalQcUseCases,
    private readonly config: ConfigService,
    @Inject(PICKUP_APPOINTMENTS)
    private readonly appointments: PickupAppointmentRepository,
    private readonly calendar: PickupCalendar,
    private readonly maintenance: MaintenanceUseCases,
    private readonly deliveryAppointments: DeliveryAppointmentUseCases,
    private readonly handoverProof: GetFullOrderHandoverUseCase,
    private readonly deliveryHandover: DeliveryHandoverUseCases,
    private readonly claimHandback: ClaimHandbackUseCases,
    @Inject(DELIVERY_QR_OTP) private readonly otp: DeliveryQrOtp,
  ) {}

  async create(
    orderId: string,
    expectedSessionId?: string,
    reason?: string,
  ): Promise<PickupHandoverSessionResponse> {
    const reissue =
      expectedSessionId === undefined
        ? undefined
        : this.uuid(expectedSessionId);
    if (
      (reissue && !reason?.trim()) ||
      (reason?.length ?? 0) > 1000 ||
      (reason && !reissue)
    )
      throw new BadRequestException(
        'Provide the current session and a reason when reissuing QR',
      );
    const order = await this.eligibleOrder(
      await this.orders.getContext(this.uuid(orderId)),
    );
    const appointment = await this.appointments.getActive(order.orderId);
    if (!appointment || appointment.date !== this.calendar.localDay())
      throw new ConflictException('Pickup requires an appointment for today');
    const recipientName = order.recipientName?.trim();
    if (!recipientName)
      throw new ConflictException('Order is missing its pickup recipient name');
    const session = this.newSession(order, appointment.appointmentId);
    return this.toResponse(
      await this.repository.create(
        session,
        recipientName,
        reissue,
        reason?.trim(),
      ),
    );
  }

  /** Store staff view of a pickup session: state only, never the QR token. */
  async getForStaff(sessionId: string): Promise<PickupHandoverSessionDetail> {
    const session = await this.repository.getSession(this.uuid(sessionId));
    const [receipt, order] = await Promise.all([
      this.repository.getSessionReceipt(session.id),
      this.orders.getContext(session.orderId),
    ]);
    return {
      ...this.toResponse(session),
      orderId: session.orderId,
      completedAt: receipt?.completedAt.toISOString(),
      handoverRecorded: Boolean(receipt),
      handoverId: receipt?.id,
      ringItems: (order.items ?? []).map(
        ({ ringItemId, ringItemVersionId }) => ({
          ringItemId,
          ringItemVersionId,
        }),
      ),
    };
  }

  /** Store staff view of an order's pickup sessions, newest first: state only, never QR material. */
  async listForStaff(
    orderId: string,
  ): Promise<ListPickupHandoverSessionsResponse> {
    const history = await this.repository.listSessionHistory(
      this.uuid(orderId),
    );
    return {
      items: history.items.map(({ session, createdAt, completedAt }) => ({
        sessionId: session.id,
        status: session.status,
        createdAt: createdAt.toISOString(),
        expiresAt: session.expiresAt.toISOString(),
        verifiedAt: session.verifiedAt?.toISOString(),
        completedAt: completedAt?.toISOString(),
        replaceable: isPickupSessionReplaceable(
          session,
          history.currentSessionId,
          history.handedOver,
        ),
      })),
    };
  }

  async issueQrReissueChallenge(
    request: IssueDeliveryQrReissueChallengeRequest,
    ownerIdentityId: string,
  ) {
    const order = await this.orders.getContext(this.uuid(request.orderId));
    if (order.ownerIdentityId !== ownerIdentityId.toLowerCase())
      throw new NotFoundException('Handover order not found');
    if (order.fulfillmentMode !== 'PICKUP')
      return this.deliveryHandover.issueReissueChallenge(
        request,
        ownerIdentityId,
      );
    const session = await this.requireReissuable(
      order,
      this.uuid(request.expectedSessionId),
    );
    return this.otp.issue({
      actor: request.actor,
      orderId: order.orderId,
      sessionId: session.id,
      qrBinding: session.tokenHash,
    });
  }

  async reissueQr(request: ReissueDeliveryQrRequest, ownerIdentityId: string) {
    const order = await this.orders.getContext(this.uuid(request.orderId));
    if (order.ownerIdentityId !== ownerIdentityId.toLowerCase())
      throw new NotFoundException('Handover order not found');
    if (order.fulfillmentMode !== 'PICKUP')
      return this.deliveryHandover.reissue(request, ownerIdentityId);
    const requestId = this.uuid(request.requestId);
    const challengeId = this.uuid(request.challengeId);
    const expected = this.uuid(request.expectedSessionId);
    if (!/^\d{6}$/.test(request.otp))
      throw new BadRequestException('Invalid pickup QR verification code');
    const replay = await this.repository.findReissued(
      order.orderId,
      requestId,
      expected,
      challengeId,
    );
    if (replay)
      return {
        sessionId: replay.id,
        expiresAt: replay.expiresAt.toISOString(),
      };
    const session = await this.requireReissuable(order, expected);
    const result = await this.otp.consume({
      scope: {
        actor: request.actor,
        orderId: order.orderId,
        sessionId: session.id,
        qrBinding: session.tokenHash,
      },
      challengeId,
      otp: request.otp,
    });
    if (!result.verified)
      throw new UnauthorizedException(
        'Pickup QR verification was not confirmed',
      );
    const recipientName = order.recipientName?.trim();
    if (!recipientName)
      throw new ConflictException('Order is missing its pickup recipient name');
    const saved = await this.repository.create(
      this.newSession(order, session.appointmentId),
      recipientName,
      expected,
      'CUSTOMER_OTP_REISSUE',
      { requestId, challengeId },
    );
    return { sessionId: saved.id, expiresAt: saved.expiresAt.toISOString() };
  }

  /** The current unfinished session of today's appointment, not inside its 15-minute verification window. */
  private async requireReissuable(
    order: GetPickupOrderContextResponse,
    expected: string,
  ) {
    await this.eligibleOrder(order);
    const { session, receipt } = await this.repository.getOrderProgress(
      order.orderId,
    );
    if (
      receipt ||
      !session ||
      session.id !== expected ||
      !['CREATED', 'EXPIRED'].includes(session.status)
    )
      throw new ConflictException(
        receipt || session?.id !== expected || session.status !== 'VERIFIED'
          ? 'Pickup QR is no longer available for reissue'
          : 'SESSION_ALREADY_VERIFIED',
      );
    await this.requireCurrentAppointment(session);
    return session;
  }

  private newSession(
    order: GetPickupOrderContextResponse,
    appointmentId: string | undefined,
  ): PickupSession {
    const ttlSeconds = this.config.getOrThrow<number>(
      'operations.pickupQrTtlSeconds',
    );
    const session: PickupSession = {
      id: randomUUID(),
      orderId: order.orderId,
      appointmentId,
      status: 'CREATED',
      expiresAt: new Date(Date.now() + ttlSeconds * 1000),
      nonce: randomUUID(),
      tokenHash: '',
    };
    session.tokenHash = this.hashToken(this.issueToken(session, order));
    return session;
  }

  async get(
    sessionId: string,
    customerIdentityId: string,
  ): Promise<PickupHandoverSessionResponse> {
    // An AFTER_SALES_RETURN session belongs to a claim: its requester reads it, not the order owner.
    const claimSession = await this.claimHandback.find(this.uuid(sessionId));
    if (claimSession) {
      return this.claimHandback.get(claimSession, customerIdentityId);
    }
    const session = await this.repository.getSession(this.uuid(sessionId));
    const order = await this.requireOwner(session.orderId, customerIdentityId);
    const response = this.toResponse(session);
    if (session.status !== 'CREATED') return response;
    await this.requireCurrentAppointment(session);
    await this.eligibleOrder(order);
    const token = this.issueToken(session, order);
    if (!this.matchesToken(token, session.tokenHash)) {
      throw new ConflictException('Pickup QR no longer matches this order');
    }
    return { ...response, qrToken: token };
  }

  async verify(
    sessionId: string,
    token: string,
    actorId: string,
  ): Promise<PickupHandoverSessionResponse> {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token))
      throw new BadRequestException('Invalid pickup QR token format');
    const claimSession = await this.claimHandback.find(this.uuid(sessionId));
    if (claimSession) {
      return this.claimHandback.verify(claimSession, token, actorId);
    }
    const session = await this.repository.getSession(this.uuid(sessionId));
    if (session.status !== 'CREATED')
      throw new ConflictException('Pickup QR is expired or already used');
    await this.requireCurrentAppointment(session);
    const order = await this.eligibleOrder(
      await this.orders.getContext(session.orderId),
    );
    if (
      !this.matchesToken(token, session.tokenHash) ||
      !this.matchesToken(this.issueToken(session, order), session.tokenHash)
    ) {
      throw new ConflictException('Pickup QR is invalid for this session');
    }
    return this.toResponse(await this.repository.verify(session, actorId));
  }

  async complete(
    sessionId: string,
    ringItemIds: string[],
    actorId: string,
    notes?: string,
  ) {
    if (
      !Array.isArray(ringItemIds) ||
      ringItemIds.length < 1 ||
      ringItemIds.length > 2 ||
      (notes?.length ?? 0) > 1000
    ) {
      throw new BadRequestException('Invalid pickup receipt details');
    }
    const ids = new Set(ringItemIds.map((id) => this.uuid(id)));
    if (ids.size !== ringItemIds.length)
      throw new BadRequestException('Pickup ring ids must be unique');
    const claimSession = await this.claimHandback.find(this.uuid(sessionId));
    if (claimSession) {
      return this.claimHandback.complete(
        claimSession,
        ringItemIds,
        actorId,
        notes,
      );
    }
    const session = await this.repository.getSession(this.uuid(sessionId));
    const order = await this.eligibleOrder(
      await this.orders.getContext(session.orderId),
      session.status === 'COMPLETED',
    );
    const { items, finalConfirmationId } = order;
    if (
      items.length !== ids.size ||
      !items.every(({ ringItemId }) => ids.has(ringItemId))
    ) {
      throw new ConflictException(
        'All and only the confirmed ring items must be handed over',
      );
    }
    if (
      session.status !== 'COMPLETED' &&
      (session.status !== 'VERIFIED' ||
        !this.matchesToken(this.issueToken(session, order), session.tokenHash))
    ) {
      throw new ConflictException(
        'Pickup session must be verified for the current order',
      );
    }
    const receipt = await this.repository.complete(
      session,
      actorId,
      finalConfirmationId,
      items,
      notes?.trim() || undefined,
    );
    const { status } = await this.orders.complete({
      orderId: order.orderId,
      ringItemId: ringItemIds[0].toLowerCase(),
      handoverId: receipt.id,
    });
    if (status === 'COMPLETED') {
      try {
        await this.maintenance.activateAfterHandover(order.orderId, receipt.id);
      } catch (error: unknown) {
        this.logger.warn(
          `Purchased maintenance activation deferred for order ${order.orderId}`,
          error,
        );
      }
    }
    return {
      handoverId: receipt.id,
      completedAt: receipt.completedAt.toISOString(),
      orderStatus: status,
    };
  }

  async getStatus(
    orderId: string,
    customerIdentityId: string,
  ): Promise<GetPickupHandoverStatusResponse> {
    const order = await this.requireOwner(
      this.uuid(orderId),
      customerIdentityId,
    );
    if (await this.repository.isRecoveryPending(order.orderId))
      return {
        status: 'RECOVERY_IN_PROGRESS',
        orderStatus: order.status,
        handoverStatus: 'RECOVERY_IN_PROGRESS',
        availablePickupDates: [],
        availableDeliveryDates: [],
      };
    if (order.fulfillmentMode === 'DELIVERY') {
      const [schedule, proof, session] = await Promise.all([
        this.deliveryAppointments.status(order),
        this.handoverProof.executeFullOrderProofForOrder(order.orderId),
        this.deliveryHandover.currentForOrder(order.orderId),
      ]);
      const deliveryProof =
        proof?.handoverType === 'SALE_DELIVERY' ? proof : undefined;
      const status = deliveryProof
        ? 'COMPLETED'
        : (session?.status ?? 'NOT_STARTED');
      return {
        ...schedule,
        status,
        orderStatus: order.status,
        handoverStatus: status,
        handoverId: deliveryProof?.handoverId,
        sessionId: session?.sessionId,
        completedAt: deliveryProof?.completedAt.toISOString(),
        deliveryProof: deliveryProof?.deliveryProof,
        benefitActivationStatus:
          deliveryProof &&
          (await this.readActivationStatus(
            order.orderId,
            order.status,
            deliveryProof.handoverId,
          )),
        availablePickupDates: [],
      };
    }
    if (order.fulfillmentMode !== 'PICKUP')
      throw new NotFoundException('Pickup not found');
    const { session, receipt } = await this.repository.getOrderProgress(
      order.orderId,
    );
    const appointment = await this.appointments.getActive(order.orderId);
    const status = receipt ? 'COMPLETED' : (session?.status ?? 'NOT_STARTED');
    return {
      status,
      handoverStatus: status,
      orderStatus: order.status,
      handoverId: receipt?.id,
      completedAt: receipt?.completedAt.toISOString(),
      sessionId: session?.id,
      appointment,
      availablePickupDates:
        !receipt &&
        order.status === 'READY_FOR_HANDOVER' &&
        !order.pickupBlocked
          ? await this.calendar.pickupDates()
          : [],
      benefitActivationStatus: receipt
        ? await this.readActivationStatus(
            order.orderId,
            order.status,
            receipt.id,
          )
        : undefined,
    };
  }

  private async readActivationStatus(
    orderId: string,
    orderStatus: string,
    handoverId: string,
  ) {
    if (orderStatus !== 'COMPLETED') return 'PENDING';
    try {
      return await this.maintenance.getActivationStatus(orderId, handoverId);
    } catch (error: unknown) {
      this.logger.warn(
        `Could not read maintenance activation for order ${orderId}`,
        error,
      );
      return 'PENDING';
    }
  }

  private async requireCurrentAppointment(session: PickupSession) {
    const appointment = await this.appointments.getActive(session.orderId);
    if (
      !appointment ||
      appointment.appointmentId !== session.appointmentId ||
      appointment.date !== this.calendar.localDay()
    )
      throw new ConflictException(
        'Pickup QR does not match the current appointment',
      );
  }

  private async requireOwner(
    orderId: string,
    customerIdentityId: string,
  ): Promise<GetPickupOrderContextResponse> {
    const order = await this.orders.getContext(orderId);
    if (order.ownerIdentityId !== customerIdentityId.toLowerCase())
      throw new NotFoundException('Pickup not found');
    return order;
  }

  private async eligibleOrder(
    order: GetPickupOrderContextResponse,
    retry = false,
  ) {
    if (
      order.fulfillmentMode !== 'PICKUP' ||
      order.pickupBlocked ||
      !order.finalConfirmationId ||
      !order.items?.length ||
      !(
        (order.status === 'READY_FOR_HANDOVER' &&
          order.finalPaymentSatisfied &&
          order.invoiceIssued) ||
        (retry && order.status === 'COMPLETED')
      )
    ) {
      throw new ConflictException(
        'Pickup requires a confirmed order, final payment and an issued invoice',
      );
    }
    const { orderId, finalConfirmationId, items } = order;
    if (order.status !== 'COMPLETED') {
      const proof = await this.finalQc.getProof({
        orderId,
        finalConfirmationId,
      });
      const versions = new Map(
        proof.items?.map(({ ringItemId, ringItemVersionId }) => [
          ringItemId,
          ringItemVersionId,
        ]),
      );
      if (
        !proof.ready ||
        versions.size !== items.length ||
        items.some(
          ({ ringItemId, ringItemVersionId }) =>
            versions.get(ringItemId) !== ringItemVersionId,
        )
      ) {
        throw new ConflictException(
          'Latest Final QC must pass for all confirmed ring items',
        );
      }
    }
    return { ...order, finalConfirmationId, items };
  }

  private uuid(id: string): string {
    if (!isUUID(id))
      throw new BadRequestException('Pickup resource id must be a UUID');
    return id.toLowerCase();
  }

  private issueToken(
    session: PickupSession,
    order: GetPickupOrderContextResponse,
  ): string {
    const secret = this.config.get<string>('operations.pickupQrSecret');
    if (!secret)
      throw new ServiceUnavailableException('Pickup QR signing is unavailable');
    return createHmac('sha256', secret)
      .update(
        JSON.stringify([
          session.orderId,
          session.id,
          session.appointmentId,
          order.ownerIdentityId,
          order.finalConfirmationId,
          session.nonce,
          session.expiresAt.toISOString(),
        ]),
      )
      .digest('base64url');
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private matchesToken(token: string, hash: string): boolean {
    const stored = Buffer.from(hash, 'hex');
    const actual = Buffer.from(this.hashToken(token), 'hex');
    return stored.length === actual.length && timingSafeEqual(stored, actual);
  }

  private toResponse(session: PickupSession): PickupHandoverSessionResponse {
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
    };
  }
}
