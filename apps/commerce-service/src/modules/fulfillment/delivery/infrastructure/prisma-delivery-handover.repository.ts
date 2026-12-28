import type { RedeliveryFee } from '../application/redelivery-fees.port';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import type {
  PrepareRedeliveryRequest,
  PrepareRedeliveryResponse,
  ReportDeliveryFailedRequest,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import { readDeliveryPoint } from '../../appointments/application/delivery-feasibility.port';
import { SystemConfigurationReader } from '../../../shared/system-configurations/system-configuration.reader';
import {
  FIRST_DELIVERY_ATTEMPT_NO,
  countCountedFailures,
  decideRedeliveryFault,
  reachesDeclineLimit,
  reachesFailedAttemptLimit,
} from '../../shared/delivery-attempts/delivery-attempts';
import { readFailedAttempts } from '../../shared/delivery-attempts/infrastructure/read-failed-attempts';
import { countDeliveryDeclines } from '../../shared/delivery-attempts/infrastructure/read-delivery-declines';
import {
  DELIVERY_VERIFICATION_MS,
  type CompleteDeliveryHandover,
  type DeliveryHandoverRepository,
  type DeliverySession,
  type ReissueDeliveryHandover,
} from '../application/delivery-handover.repository';

import {
  requireDispatchUnblocked,
  requireHandoverUnblocked,
} from '../../handover/infrastructure/handover-recovery-events';
import { BookingClockRecorder } from '../../shared/booking-clock/infrastructure/booking-clock.recorder';
import { REQUEST_ID_IN_USE } from '../application/delivery-trip.repository';

/** B10: the event of a redelivery decision that sent the order to Store pickup instead. */
const REDELIVERY_PICKUP_FALLBACK = 'REDELIVERY_PICKUP_FALLBACK';

const SESSION = {
  handover_sessions: true,
  delivery_trip_stops: {
    where: { removed_at: null },
    include: {
      trip: {
        select: {
          id: true,
          status: true,
          shipper_user_id: true,
          trip_date: true,
        },
      },
    },
    take: 1,
  },
} satisfies Prisma.deliveriesInclude;

function mapSession(
  delivery: Prisma.deliveriesGetPayload<{ include: typeof SESSION }> | null,
): DeliverySession | undefined {
  const session = delivery?.handover_sessions;
  const trip = delivery?.delivery_trip_stops[0]?.trip;
  if (
    !delivery ||
    !session?.appointment_id ||
    session.handover_type !== 'SALE_DELIVERY' ||
    !trip ||
    trip.shipper_user_id !== delivery.assigned_delivery_staff_id
  )
    return undefined;
  return {
    sessionId: session.id,
    deliveryId: delivery.id,
    appointmentId: session.appointment_id,
    orderId: delivery.order_id,
    recipientName: session.recipient_name,
    shipperId: trip.shipper_user_id,
    status: session.status,
    deliveryStatus: delivery.status,
    tripStatus: trip.status,
    tripId: trip.id,
    scheduledDate: trip.trip_date.toISOString().slice(0, 10),
    attemptNo: delivery.attempt_no,
    expiresAt: session.expires_at,
    nonce: session.qr_nonce,
    tokenHash: session.token_hash,
    verifiedAt: session.verified_at ?? undefined,
    receiptId: delivery.handover_record_id ?? undefined,
  };
}

@Injectable()
export class PrismaDeliveryHandoverRepository implements DeliveryHandoverRepository {
  constructor(
    private readonly prisma: LegacyPrismaService,
    private readonly clock: BookingClockRecorder,
    private readonly settings: SystemConfigurationReader,
  ) {}

  async findBySession(sessionId: string) {
    return mapSession(
      await this.prisma.deliveries.findFirst({
        where: { handover_session_id: sessionId, claim_id: null },
        include: SESSION,
      }),
    );
  }

  async findByDelivery(deliveryId: string) {
    return mapSession(
      await this.prisma.deliveries.findFirst({
        where: { id: deliveryId, claim_id: null },
        include: SESSION,
      }),
    );
  }

  async findForOrder(orderId: string) {
    return mapSession(
      await this.prisma.deliveries.findFirst({
        where: {
          order_id: orderId,
          claim_id: null,
          handover_session_id: { not: null },
          delivery_trip_stops: {
            some: {
              removed_at: null,
              trip: { status: { in: ['PUBLISHED', 'IN_PROGRESS', 'CLOSED'] } },
            },
          },
        },
        orderBy: { attempt_no: 'desc' },
        include: SESSION,
      }),
    );
  }

  async findReissued(
    orderId: string,
    requestId: string,
    oldSessionId: string,
    challengeId: string,
  ) {
    const key = `delivery-qr-reissued:${orderId}:${requestId}`;
    const prior = await this.prisma.fulfillment_events.findUnique({
      where: { dedupe_key: key },
    });
    if (!prior) return undefined;
    const payload = prior.payload_json;
    if (
      !payload ||
      typeof payload !== 'object' ||
      Array.isArray(payload) ||
      payload.previousSessionId !== oldSessionId ||
      payload.challengeId !== challengeId ||
      typeof payload.sessionId !== 'string'
    )
      throw new ConflictException(
        'The same QR reissue request has different data',
      );
    const current = await this.findBySession(payload.sessionId);
    if (!current || current.orderId !== orderId)
      throw new ConflictException('The delivery QR has changed again');
    return current;
  }

  async reissue({
    previous,
    replacement,
    requestId,
    challengeId,
  }: ReissueDeliveryHandover) {
    return this.prisma.$transaction(async (tx) => {
      const current = await this.lockCurrent(tx, previous, previous.shipperId);
      await this.requireNoException(tx, current);
      const now = new Date();
      const cancelled = await tx.fulfillment_events.findFirst({
        where: {
          order_id: current.orderId,
          event_type: 'ORDER_CANCELLATION_STARTED',
        },
        select: { id: true },
      });
      if (
        cancelled ||
        current.receiptId ||
        !['PUBLISHED', 'IN_PROGRESS'].includes(current.tripStatus) ||
        ![
          'ASSIGNED',
          'READY_FOR_PICKUP',
          'PICKED_UP',
          'OUT_FOR_DELIVERY',
        ].includes(current.deliveryStatus) ||
        !['CREATED', 'VERIFIED', 'EXPIRED'].includes(current.status) ||
        (current.verifiedAt &&
          current.verifiedAt.getTime() + DELIVERY_VERIFICATION_MS >
            now.getTime()) ||
        replacement.expiresAt <= now
      )
        throw new ConflictException('Delivery QR can no longer be reissued');
      const retired = await tx.handover_sessions.update({
        where: { id: current.sessionId },
        data: { status: 'CANCELLED' },
      });
      await tx.handover_sessions.create({
        data: {
          id: replacement.sessionId,
          order_id: current.orderId,
          appointment_id: current.appointmentId,
          handover_type: 'SALE_DELIVERY',
          recipient_name: retired.recipient_name,
          recipient_phone: retired.recipient_phone,
          expires_at: replacement.expiresAt,
          qr_nonce: replacement.nonce,
          token_hash: replacement.tokenHash,
        },
      });
      await tx.deliveries.update({
        where: { id: current.deliveryId },
        data: { handover_session_id: replacement.sessionId },
      });
      await tx.fulfillment_events.create({
        data: {
          order_id: current.orderId,
          delivery_id: current.deliveryId,
          event_type: 'DELIVERY_QR_REISSUED',
          dedupe_key: `delivery-qr-reissued:${current.orderId}:${requestId}`,
          processed_at: now,
          payload_json: {
            previousSessionId: current.sessionId,
            sessionId: replacement.sessionId,
            challengeId,
          },
        },
      });
      return replacement;
    });
  }

  async verify(session: DeliverySession, actorId: string, requestId: string) {
    return this.prisma.$transaction(async (tx) => {
      const current = await this.lockCurrent(tx, session, actorId);
      const key = `delivery-qr-verified:${current.deliveryId}:${requestId}`;
      const prior = await tx.fulfillment_events.findUnique({
        where: { dedupe_key: key },
      });
      if (prior) {
        const saved = this.assertAction(prior.payload_json, {
          sessionId: current.sessionId,
          actorId,
        });
        // M7 R2: the original result; events from before M7 have no verifiedAt.
        return typeof saved.verifiedAt === 'string'
          ? {
              ...current,
              status: 'VERIFIED',
              verifiedAt: new Date(saved.verifiedAt),
            }
          : current;
      }
      await this.requireInTransit(tx, current);
      const now = new Date();
      const result = await tx.handover_sessions.updateMany({
        where: {
          id: current.sessionId,
          status: 'CREATED',
          expires_at: { gt: now },
          token_hash: session.tokenHash,
        },
        data: {
          status: 'VERIFIED',
          verified_via: 'QR',
          verified_by_user_id: actorId,
          verified_at: now,
        },
      });
      if (result.count !== 1)
        throw new ConflictException('Delivery QR is expired or already used');
      await tx.fulfillment_events.create({
        data: {
          order_id: current.orderId,
          delivery_id: current.deliveryId,
          event_type: 'DELIVERY_QR_VERIFIED',
          dedupe_key: key,
          processed_at: now,
          payload_json: {
            sessionId: current.sessionId,
            actorId,
            verifiedAt: now.toISOString(),
          },
        },
      });
      return { ...current, status: 'VERIFIED', verifiedAt: now };
    });
  }

  async complete({
    session,
    actorId,
    requestId,
    finalConfirmationId,
    items,
    actualRecipientName,
    actualRecipientRelation,
  }: CompleteDeliveryHandover) {
    return this.prisma.$transaction(async (tx) => {
      const current = await this.lockCurrent(tx, session, actorId);
      const key = `delivery-completed:${current.deliveryId}:${requestId}`;
      const prior = await tx.fulfillment_events.findUnique({
        where: { dedupe_key: key },
      });
      const proof = {
        sessionId: current.sessionId,
        actorId,
        actualRecipientName: actualRecipientName ?? null,
        actualRecipientRelation: actualRecipientRelation ?? null,
      };
      if (prior) this.assertAction(prior.payload_json, proof);
      if (current.receiptId) {
        const receipt = await tx.handover_records.findUniqueOrThrow({
          where: { id: current.receiptId },
          select: { id: true, completed_at: true },
        });
        return { handoverId: receipt.id, completedAt: receipt.completed_at };
      }
      await this.requireInTransit(tx, current);
      const now = new Date();
      const verified = await tx.handover_sessions.findFirst({
        where: {
          id: current.sessionId,
          status: 'VERIFIED',
          verified_by_user_id: actorId,
          verified_via: 'QR',
          verified_at: {
            gt: new Date(now.getTime() - DELIVERY_VERIFICATION_MS),
          },
        },
        select: { verified_at: true },
      });
      if (!verified?.verified_at)
        throw new ConflictException(
          'A verified delivery QR is required within the last 15 minutes',
        );
      // Effective address and pin at completion: the attempt's saved address (updated by an
      // approved change) with the pin from it, or from the booked appointment.
      const [attempt, booking] = await Promise.all([
        tx.deliveries.findUniqueOrThrow({
          where: { id: current.deliveryId },
          select: { address_snapshot_json: true },
        }),
        tx.appointments.findUnique({
          where: { id: current.appointmentId },
          select: { delivery_snapshot_json: true },
        }),
      ]);
      const saved = attempt.address_snapshot_json;
      const deliveredAddress =
        saved && typeof saved === 'object' && !Array.isArray(saved)
          ? {
              ...saved,
              ...(readDeliveryPoint(saved) ??
                readDeliveryPoint(booking?.delivery_snapshot_json)),
            }
          : undefined;
      const snapshot = {
        finalConfirmationId,
        appointmentId: current.appointmentId,
        items: items.map(({ ringItemId, ringItemVersionId }) => ({
          ringItemId,
          ringItemVersionId,
        })),
        ...(actualRecipientName && { actualRecipientName }),
        ...(actualRecipientRelation && { actualRecipientRelation }),
        ...(deliveredAddress && { deliveredAddress }),
      };
      const recordHash = createHash('sha256')
        .update(
          JSON.stringify([
            current.orderId,
            current.deliveryId,
            current.sessionId,
            'SALE_DELIVERY',
            snapshot,
            actorId,
            verified.verified_at.toISOString(),
            now.toISOString(),
          ]),
        )
        .digest('hex');
      const receipt = await tx.handover_records.create({
        data: {
          order_id: current.orderId,
          handover_session_id: current.sessionId,
          handover_type: 'SALE_DELIVERY',
          verification_method: 'QR',
          verification_reference: current.sessionId,
          handover_actor_user_id: actorId,
          record_hash: recordHash,
          completed_at: now,
          handed_over_items_snapshot_json: snapshot,
        },
      });
      await tx.handover_sessions.update({
        where: { id: current.sessionId },
        data: { status: 'COMPLETED' },
      });
      await tx.appointments.update({
        where: { id: current.appointmentId },
        data: { status: 'COMPLETED' },
      });
      // B11: the handover ends the 30-day clock.
      await this.clock.record(
        tx,
        current.orderId,
        { type: 'END', reason: 'HANDED_OVER' },
        now,
      );
      await tx.deliveries.update({
        where: { id: current.deliveryId },
        data: {
          status: 'DELIVERED',
          handover_record_id: receipt.id,
          delivered_at: now,
          updated_at: now,
        },
      });
      await tx.fulfillment_events.createMany({
        data: [
          {
            order_id: current.orderId,
            delivery_id: current.deliveryId,
            event_type: 'DELIVERY_COMPLETED',
            dedupe_key: key,
            processed_at: now,
            payload_json: proof,
          },
          {
            order_id: current.orderId,
            delivery_id: current.deliveryId,
            event_type: 'DELIVERY_COMPLETION_PENDING',
            dedupe_key: 'delivery-completion:' + receipt.id,
            due_at: now,
            payload_json: {
              handoverId: receipt.id,
              ringItemId: items[0].ringItemId,
            },
          },
          ...items
            .filter((item) => item.memoryEligible)
            .map((item) => ({
              order_id: current.orderId,
              delivery_id: current.deliveryId,
              event_type: 'MEMORY_ACTIVATION_PENDING',
              dedupe_key: `memory-activation:${receipt.id}:${item.ringItemId}`,
              due_at: now,
              payload_json: {
                handoverId: receipt.id,
                ringItemId: item.ringItemId,
              },
            })),
        ],
      });
      await this.queueEta(tx, current, key, now);
      return { handoverId: receipt.id, completedAt: receipt.completed_at };
    });
  }

  async fail(
    session: DeliverySession,
    actorId: string,
    request: Omit<ReportDeliveryFailedRequest, 'actor' | 'deliveryId'>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const current = await this.lockCurrent(tx, session, actorId);
      const key = `delivery-failed:${current.deliveryId}:${request.requestId}`;
      const existing = await tx.fulfillment_events.findUnique({
        where: { dedupe_key: key },
      });
      const data = {
        sessionId: current.sessionId,
        actorId,
        reasonCode: request.reasonCode,
        note: request.note ?? null,
      };
      const response = {
        deliveryId: current.deliveryId,
        status: 'DELIVERY_FAILED',
        attemptNo: current.attemptNo,
      };
      if (existing) {
        const previous = existing.payload_json;
        if (
          !previous ||
          typeof previous !== 'object' ||
          Array.isArray(previous) ||
          Object.entries(data).some(
            ([field, value]) => previous[field] !== value,
          )
        )
          throw new ConflictException(REQUEST_ID_IN_USE);
        return response;
      }
      await this.requireInTransit(tx, current);
      const now = new Date();
      await tx.deliveries.update({
        where: { id: current.deliveryId },
        data: {
          status: 'DELIVERY_FAILED',
          failure_reason: request.reasonCode,
          failed_at: now,
          updated_at: now,
        },
      });
      await tx.handover_sessions.update({
        where: { id: current.sessionId },
        data: { status: 'CANCELLED' },
      });
      await tx.fulfillment_events.createMany({
        data: [
          {
            order_id: current.orderId,
            delivery_id: current.deliveryId,
            event_type: 'DELIVERY_FAILED_ATTEMPT',
            dedupe_key: key,
            processed_at: now,
            payload_json: data,
          },
          {
            order_id: current.orderId,
            delivery_id: current.deliveryId,
            event_type: 'DELIVERY_FAILED_EMAIL',
            dedupe_key: 'DELIVERY_FAILED_EMAIL:' + current.deliveryId,
            due_at: now,
          },
        ],
      });
      await this.queueEta(tx, current, key, now);
      return response;
    });
  }

  private async queueEta(
    tx: Prisma.TransactionClient,
    current: DeliverySession,
    source: string,
    now: Date,
  ) {
    await tx.fulfillment_events.create({
      data: {
        order_id: current.orderId,
        event_type: 'DELIVERY_ETA_RECALCULATE',
        dedupe_key: `DELIVERY_ETA_RECALCULATE:${current.tripId}:${source}`,
        created_at: now,
        due_at: now,
        payload_json: { tripId: current.tripId },
      },
    });
  }

  async prepareRedelivery(
    request: Omit<PrepareRedeliveryRequest, 'actor'>,
    actorId: string,
    fee: RedeliveryFee,
  ): Promise<PrepareRedeliveryResponse> {
    const parent = await this.prisma.deliveries.findUnique({
      where: { id: request.deliveryId },
      select: { order_id: true },
    });
    if (!parent) throw new NotFoundException('Delivery not found');
    // Pricing rules (2026-12-11): the REDELIVERY_FEE rule of the decision's reason was read by
    // the use case before the transaction; REDELIVERY_FEE_VND is no longer read.
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('pickup:' || ${parent.order_id}::uuid::text, 0))`;
      const key = `redelivery-prepared:${request.deliveryId}:${request.requestId}`;
      const prior = await tx.fulfillment_events.findUnique({
        where: { dedupe_key: key },
      });
      if (prior) {
        const data = prior.payload_json;
        if (
          !data ||
          typeof data !== 'object' ||
          Array.isArray(data) ||
          !prior.delivery_id ||
          data.actorId !== actorId ||
          data.reason !== request.reason ||
          data.customerAtFault !== request.customerAtFault ||
          (data.confirmMemoraFault ?? null) !==
            (request.confirmMemoraFault ?? null)
        )
          throw new ConflictException(
            'The same redelivery decision has different data',
          );
        const delivery = await tx.deliveries.findUniqueOrThrow({
          where: { id: prior.delivery_id },
        });
        // B10: the rejected MEMORA-fault reason reached the limit; no redelivery was opened.
        if (prior.event_type === REDELIVERY_PICKUP_FALLBACK)
          return {
            deliveryId: delivery.id,
            status: delivery.status,
            attemptNo: delivery.attempt_no,
            amountDue: 0,
            pickupFallback: true,
          };
        return {
          deliveryId: delivery.id,
          status: delivery.status,
          attemptNo: delivery.attempt_no,
          amountDue: delivery.adjustment_amount.toNumber(),
        };
      }
      const source = await tx.deliveries.findFirst({
        where: {
          id: request.deliveryId,
          claim_id: null,
          status: 'RETURNED_TO_STORE',
        },
      });
      // Proof of a real failed attempt: a DELIVERY_FAILED_ATTEMPT, then a Store return
      // receipt recorded after it. Two operational returns alone do not qualify.
      const failedAttempt = await tx.fulfillment_events.findFirst({
        where: {
          delivery_id: request.deliveryId,
          event_type: 'DELIVERY_FAILED_ATTEMPT',
        },
        orderBy: { created_at: 'asc' },
        select: { created_at: true },
      });
      const [proof, blocked, newer, pickup] = await Promise.all([
        failedAttempt
          ? tx.fulfillment_events.count({
              where: {
                delivery_id: request.deliveryId,
                event_type: 'STORE_RETURN_RECEIVE',
                created_at: { gt: failedAttempt.created_at },
              },
            })
          : Promise.resolve(0),
        tx.fulfillment_events.findFirst({
          where: {
            order_id: parent.order_id,
            event_type: 'ORDER_CANCELLATION_STARTED',
          },
          select: { id: true },
        }),
        // Only the newest attempt can be redelivered (attempt_no is the sequence number).
        source
          ? tx.deliveries.findFirst({
              where: {
                order_id: parent.order_id,
                claim_id: null,
                attempt_no: { gt: source.attempt_no },
              },
              select: { id: true },
            })
          : Promise.resolve(null),
        tx.fulfillment_events.findFirst({
          where: {
            order_id: parent.order_id,
            event_type: 'DELIVERY_PICKUP_PENDING',
          },
          select: { id: true },
        }),
      ]);
      const address = source?.address_snapshot_json;
      if (
        !source ||
        proof < 1 ||
        blocked ||
        newer ||
        pickup ||
        !address ||
        typeof address !== 'object' ||
        Array.isArray(address)
      )
        throw new ConflictException(
          'Redelivery requires the returned parcel from the latest failed physical attempt',
        );
      // B10: the Manager confirms or rejects a MEMORA-fault reason here.
      const decision = decideRedeliveryFault({
        failureReason: source.failure_reason ?? undefined,
        confirmMemoraFault: request.confirmMemoraFault,
        customerAtFault: request.customerAtFault,
      });
      if (!decision.ok) throw new BadRequestException(decision.error);
      const { attempts } = await readFailedAttempts(tx, source.order_id);
      const counted =
        attempts.filter(
          (attempt) =>
            attempt.deliveryId !== source.id && attempt.attemptCounted,
        ).length + (decision.attemptCounted ? 1 : 0);
      const now = new Date();
      const decisionData = {
        actorId,
        reason: request.reason,
        customerAtFault: request.customerAtFault,
        confirmMemoraFault: request.confirmMemoraFault ?? null,
        failureReason: source.failure_reason,
        attemptCounted: decision.attemptCounted,
      };
      const review = decision.faultReviewed && {
        attempt_counted: decision.attemptCounted,
        fault_confirmed_by_user_id: actorId,
        fault_confirmed_at: now,
        updated_at: now,
      };
      if (reachesFailedAttemptLimit(counted)) {
        // Every other way to the limit already moved the order to pickup at the Store return.
        if (!decision.faultReviewed)
          throw new ConflictException(
            'The order reached the failed delivery limit and goes to Store pickup',
          );
        // B10: the Manager rejected the MEMORA-fault reason, so this failure counts and is the
        // last one allowed: the order goes to Store pickup as after any counted second failure.
        if (review)
          await tx.deliveries.update({
            where: { id: source.id },
            data: review,
          });
        await this.startPickupFallback(tx, source.order_id, source.id, now);
        await tx.fulfillment_events.create({
          data: {
            order_id: source.order_id,
            delivery_id: source.id,
            event_type: REDELIVERY_PICKUP_FALLBACK,
            dedupe_key: key,
            processed_at: now,
            payload_json: { previousDeliveryId: source.id, ...decisionData },
          },
        });
        return {
          deliveryId: source.id,
          status: source.status,
          attemptNo: source.attempt_no,
          amountDue: 0,
          pickupFallback: true,
        };
      }
      // B8: the fee in force now is fixed into this redelivery (adjustment_amount, and the rule
      // id in REDELIVERY_PREPARED); a later rule change does not affect an open redelivery.
      const reason =
        decision.faultReviewed && !decision.attemptCounted
          ? 'MEMORA_FAULT'
          : request.customerAtFault
            ? 'CUSTOMER_AT_FAULT'
            : 'NO_CUSTOMER_FAULT';
      if (reason !== fee.reason)
        throw new ConflictException('The redelivery fee reason changed');
      const amountDue = fee.amount;
      // Keep the pin the customer confirmed on the failed attempt's appointment, so the redelivery snapshot is complete.
      const failedBooking = await tx.appointments.findFirst({
        where: {
          order_id: source.order_id,
          mode: 'DELIVERY',
          status: 'SCHEDULED',
        },
        select: { delivery_snapshot_json: true },
      });
      const pin = readDeliveryPoint(failedBooking?.delivery_snapshot_json);
      if (review)
        await tx.deliveries.update({ where: { id: source.id }, data: review });
      const delivery = await tx.deliveries.create({
        data: {
          order_id: source.order_id,
          parent_delivery_id: source.id,
          attempt_no: source.attempt_no + 1,
          recipient_name: source.recipient_name,
          recipient_email: source.recipient_email,
          recipient_phone: source.recipient_phone,
          address_snapshot_json: readDeliveryPoint(address)
            ? address
            : { ...address, ...pin },
          adjustment_amount: amountDue,
          adjustment_reason: reason,
        },
      });
      await tx.appointments.updateMany({
        where: {
          order_id: source.order_id,
          mode: 'DELIVERY',
          status: 'SCHEDULED',
        },
        data: { status: 'CANCELLED' },
      });
      await tx.fulfillment_events.createMany({
        data: [
          {
            order_id: source.order_id,
            delivery_id: delivery.id,
            event_type: 'REDELIVERY_PREPARED',
            dedupe_key: key,
            processed_at: now,
            payload_json: {
              previousDeliveryId: source.id,
              ...decisionData,
              redeliveryReason: reason,
              pricingRuleId: fee.pricingRuleId,
              amountDue,
            },
          },
          {
            order_id: source.order_id,
            delivery_id: delivery.id,
            event_type: 'DELIVERY_REBOOK_EMAIL',
            dedupe_key: 'DELIVERY_REBOOK_EMAIL:' + delivery.id,
            due_at: now,
          },
        ],
      });
      return {
        deliveryId: delivery.id,
        status: delivery.status,
        attemptNo: delivery.attempt_no,
        amountDue,
      };
    });
  }

  /** Cancel the delivery booking and queue the switch to Store pickup (same events as a Store return). */
  private async startPickupFallback(
    tx: Prisma.TransactionClient,
    orderId: string,
    deliveryId: string,
    now: Date,
  ) {
    await tx.appointments.updateMany({
      where: { order_id: orderId, mode: 'DELIVERY', status: 'SCHEDULED' },
      data: { status: 'CANCELLED' },
    });
    // B11: the switch to Store pickup ends the 30-day clock.
    await this.clock.record(
      tx,
      orderId,
      { type: 'END', reason: 'SWITCHED_TO_PICKUP' },
      now,
    );
    await tx.fulfillment_events.createMany({
      data: ['DELIVERY_PICKUP_PENDING', 'DELIVERY_PICKUP_READY'].map(
        (eventType) => ({
          order_id: orderId,
          delivery_id: deliveryId,
          event_type: eventType,
          dedupe_key: eventType + ':' + deliveryId,
          due_at: now,
        }),
      ),
    });
  }

  async getRedeliveryPaymentContext(orderId: string, deliveryId: string) {
    const delivery = await this.prisma.deliveries.findFirst({
      where: {
        id: deliveryId,
        order_id: orderId,
        claim_id: null,
        attempt_no: { gt: FIRST_DELIVERY_ATTEMPT_NO },
        status: 'CREATED',
      },
      select: { adjustment_amount: true },
    });
    if (delivery) return { amountDue: delivery.adjustment_amount.toNumber() };
    // An operational rebook keeps the first attempt: no redelivery fee applies.
    const operational = await this.prisma.deliveries.findFirst({
      where: {
        id: deliveryId,
        order_id: orderId,
        claim_id: null,
        attempt_no: FIRST_DELIVERY_ATTEMPT_NO,
        status: 'CREATED',
        fulfillment_events: {
          some: {
            event_type: 'DELIVERY_REBOOK_EMAIL',
            dedupe_key: { startsWith: 'DELIVERY_INCIDENT_REBOOK:' },
          },
        },
      },
      select: { id: true },
    });
    if (!operational)
      throw new NotFoundException('Payable redelivery not found');
    return { amountDue: 0 };
  }

  /**
   * B10: the returned delivery is the order's newest attempt and the order has reached the limit
   * of counted failed attempts, each with its failure and Store return proof.
   */
  async checkPickupFallback(orderId: string, deliveryId: string) {
    if (await this.isDeclinePickupFallback(orderId, deliveryId))
      return { ready: true };
    const attempt = await this.prisma.deliveries.findFirst({
      where: {
        id: deliveryId,
        order_id: orderId,
        claim_id: null,
        status: 'RETURNED_TO_STORE',
        handover_record_id: null,
        fulfillment_events: { some: { event_type: 'DELIVERY_PICKUP_PENDING' } },
      },
      select: { id: true },
    });
    if (!attempt) return { ready: false };
    const { latestDeliveryId, attempts } = await readFailedAttempts(
      this.prisma,
      orderId,
    );
    const returned = attempts.filter((row) => row.returnedToStore);
    const counted = countCountedFailures(returned, latestDeliveryId);
    const current = returned.find((row) => row.deliveryId === attempt.id);
    return {
      ready:
        latestDeliveryId === attempt.id &&
        current !== undefined &&
        countCountedFailures([current], latestDeliveryId) === 1 &&
        reachesFailedAttemptLimit(counted),
    };
  }

  /**
   * 04b: the order reached the decline limit and its newest attempt was cancelled with the switch
   * to Store pickup (the parcel never left the Store, so no return proof exists).
   */
  private async isDeclinePickupFallback(orderId: string, deliveryId: string) {
    const [attempt, latest] = await Promise.all([
      this.prisma.deliveries.findFirst({
        where: {
          id: deliveryId,
          order_id: orderId,
          claim_id: null,
          status: 'CANCELLED',
          handover_record_id: null,
          fulfillment_events: {
            some: {
              event_type: 'DELIVERY_PICKUP_PENDING',
              payload_json: { path: ['notice'], equals: 'DECLINE_LIMIT' },
            },
          },
        },
        select: { id: true },
      }),
      this.prisma.deliveries.findFirst({
        where: { order_id: orderId, claim_id: null },
        orderBy: { attempt_no: 'desc' },
        select: { id: true },
      }),
    ]);
    return (
      attempt !== null &&
      latest?.id === attempt.id &&
      reachesDeclineLimit(await countDeliveryDeclines(this.prisma, orderId))
    );
  }

  private async lockCurrent(
    tx: Prisma.TransactionClient,
    session: DeliverySession,
    actorId: string,
  ) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('pickup:' || ${session.orderId}::uuid::text, 0))`;
    const current = mapSession(
      await tx.deliveries.findFirst({
        where: { id: session.deliveryId, claim_id: null },
        include: SESSION,
      }),
    );
    if (
      !current ||
      current.sessionId !== session.sessionId ||
      current.shipperId !== actorId
    )
      throw new ConflictException(
        'Current delivery session or assignee changed',
      );
    return current;
  }

  private async requireNoException(
    tx: Prisma.TransactionClient,
    session: DeliverySession,
  ) {
    await requireHandoverUnblocked(tx, session.orderId);
    await requireDispatchUnblocked(tx, session.deliveryId, session.tripId);
  }

  private async requireInTransit(
    tx: Prisma.TransactionClient,
    session: DeliverySession,
  ) {
    await this.requireNoException(tx, session);
    const appointment = await tx.appointments.findFirst({
      where: {
        id: session.appointmentId,
        order_id: session.orderId,
        mode: 'DELIVERY',
        status: 'SCHEDULED',
        scheduled_date: new Date(session.scheduledDate),
      },
      select: { id: true },
    });
    const payable = await tx.deliveries.findFirst({
      where: { id: session.deliveryId, adjustment_amount: { gt: 0 } },
      select: { id: true },
    });
    if (
      !appointment ||
      session.deliveryStatus !== 'OUT_FOR_DELIVERY' ||
      session.tripStatus !== 'IN_PROGRESS'
    )
      throw new ConflictException(
        'Delivery is outside its approved trip or requires a redelivery fee',
      );
    if (payable) {
      const cutoff = await tx.fulfillment_events.findUnique({
        where: { dedupe_key: 'DELIVERY_PAYMENT_CUTOFF:' + appointment.id },
        select: { processed_at: true, payload_json: true },
      });
      const result = cutoff?.payload_json;
      if (
        !cutoff?.processed_at ||
        !result ||
        typeof result !== 'object' ||
        Array.isArray(result) ||
        result.outcome !== 'PAID_IN_TIME'
      )
        throw new ConflictException('Redelivery fee has not been confirmed');
    }
  }

  /**
   * M7 R1: the saved request must match on every field. A field an older event did not save
   * (recipient details before M7) is not compared.
   */
  private assertAction(
    saved: Prisma.JsonValue,
    expected: Record<string, string | null>,
  ): Prisma.JsonObject {
    if (
      !saved ||
      typeof saved !== 'object' ||
      Array.isArray(saved) ||
      saved.sessionId !== expected.sessionId ||
      saved.actorId !== expected.actorId ||
      Object.entries(expected).some(
        ([field, value]) => field in saved && saved[field] !== value,
      )
    )
      throw new ConflictException(REQUEST_ID_IN_USE);
    return saved;
  }

  async hasCompletionRequest(deliveryId: string, requestId: string) {
    const prior = await this.prisma.fulfillment_events.findUnique({
      where: { dedupe_key: `delivery-completed:${deliveryId}:${requestId}` },
      select: { id: true },
    });
    return Boolean(prior);
  }
}
