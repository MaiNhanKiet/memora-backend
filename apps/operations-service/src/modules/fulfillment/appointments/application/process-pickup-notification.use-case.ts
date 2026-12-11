import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FinalQcUseCases } from '../../../production/final-qc/application/final-qc.use-cases';
import { PickupCalendar } from './pickup-calendar';
import type {
  EnqueueNotificationRequest,
  GetPickupOrderContextResponse,
} from '@app/contracts';
import {
  ORDER_MILESTONES,
  type OrderMilestones,
} from '../../../shared/order-milestones/order-milestones.port';
import {
  PICKUP_NOTIFICATIONS,
  type PickupEmailEvent,
  type PickupNotificationRepository,
} from './pickup-notification.repository';
import {
  PICKUP_NOTIFICATION_DELIVERY,
  type PickupNotificationDelivery,
} from './pickup-notification-delivery.port';

import {
  DELIVERY_FEASIBILITY,
  type DeliveryFeasibility,
} from './delivery-feasibility.port';
import { SystemConfigurationReader } from '../../../shared/system-configurations/system-configuration.reader';

const VIETNAM_DATE_TIME = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit',
  minute: '2-digit',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'Asia/Ho_Chi_Minh',
});

/**
 * B11: link of the Manager summary email to the 30-day unbooked case list. A front-end path
 * assumption (the admin page that reads GET /admin/fulfillment/deliveries/unbooked-overdue).
 */
export const UNBOOKED_OVERDUE_ADMIN_PATH =
  '/admin/fulfillment/deliveries/unbooked-overdue';

/**
 * 04 (decision 10/12/2026): link of the D-1 window notice. The notice id is the
 * DELIVERY_REMINDER_D1 event id, which an email retry keeps, so the confirmation screen can send it
 * back as expectedNoticeId. A front-end path assumption, like the other customer links.
 */
export function deliveryWindowNoticePath(orderId: string, noticeId: string) {
  return `/orders/${orderId}/delivery?notice=${noticeId}`;
}

/** B2: payments completed up to this long before now are counted by the reminder check. */
const HOLD_REMINDER_PAYMENT_MARGIN_MS = 60_000;

@Injectable()
export class ProcessPickupNotificationUseCase {
  constructor(
    @Inject(PICKUP_NOTIFICATIONS)
    private readonly repository: PickupNotificationRepository,
    @Inject(PICKUP_NOTIFICATION_DELIVERY)
    private readonly delivery: PickupNotificationDelivery,
    @Inject(ORDER_MILESTONES) private readonly orders: OrderMilestones,
    private readonly config: ConfigService,
    private readonly calendar: PickupCalendar,
    @Inject(DELIVERY_FEASIBILITY) private readonly routes: DeliveryFeasibility,
    private readonly finalQc: FinalQcUseCases,
    // MANAGER_ALERT_EMAIL (central configuration), else OPERATIONS_PICKUP_MANAGER_EMAIL.
    private readonly settings: SystemConfigurationReader,
  ) {}

  get configured() {
    return this.delivery.configured;
  }

  async process(event: PickupEmailEvent, now = new Date()) {
    if (
      event.eventType === 'HANDOVER_RECOVERY_BEGIN' ||
      event.eventType === 'HANDOVER_RECOVERY_FINISH'
    ) {
      const { recoveryId, finalConfirmationId, orderId } = event;
      if (!recoveryId || !finalConfirmationId)
        return this.repository.finish(event, now);
      const phase =
        event.eventType === 'HANDOVER_RECOVERY_BEGIN' ? 'BEGIN' : 'FINISH';
      if (
        phase === 'FINISH' &&
        (await this.repository.isHandoverRecoveryStartPending(recoveryId))
      )
        return this.repository.defer(event, new Date(now.getTime() + 60_000));
      if (
        await this.finalQc.synchronizeHandoverRecovery(
          { orderId, finalConfirmationId, recoveryId },
          phase,
        )
      )
        return this.repository.finish(event, now);
      return this.repository.defer(event, new Date(now.getTime() + 5 * 60_000));
    }

    if (event.eventType === 'SHIPPER_TRIP_PUBLISHED') {
      const { tripId, shipperUserId, tripDate } = event;
      if (
        tripId &&
        shipperUserId &&
        tripDate &&
        (await this.repository.isTripPublished(tripId))
      )
        await this.delivery.announceTrip({
          tripId,
          shipperUserId,
          date: tripDate,
        });
      return this.repository.finish(event, now);
    }

    // 2026-12-11: the published trip was given to another courier (notice to the previous one).
    if (event.eventType === 'SHIPPER_TRIP_REASSIGNED') {
      const { tripId, shipperUserId, tripDate } = event;
      if (tripId && shipperUserId && tripDate)
        await this.delivery.announceShipperChange({
          changeType: 'DELIVERY_TRIP_REASSIGNED',
          tripId,
          shipperUserId,
          date: tripDate,
        });
      return this.repository.finish(event, now);
    }

    if (
      event.eventType === 'SHIPPER_DELIVERY_RESCHEDULED' ||
      event.eventType === 'SHIPPER_ASSIGNMENT_REVOKED'
    ) {
      const { tripId, shipperUserId, tripDate, deliveryId } = event;
      const revoked = event.eventType === 'SHIPPER_ASSIGNMENT_REVOKED';
      if (tripId && shipperUserId && tripDate && (!revoked || deliveryId))
        await this.delivery.announceShipperChange({
          changeType: revoked
            ? 'DELIVERY_ASSIGNMENT_REVOKED'
            : 'DELIVERY_RESCHEDULED',
          tripId,
          shipperUserId,
          date: tripDate,
          ...(revoked && { deliveryId }),
        });
      return this.repository.finish(event, now);
    }

    if (event.eventType === 'DELIVERY_ETA_RECALCULATE') {
      const route = await this.repository.getEtaRoute(event);
      if (route?.stops.length) {
        const travel = await this.routes.estimate(
          route.stops.map((stop) => stop.point),
          route.origin,
        );
        const departed = Math.max(
          now.getTime(),
          (event.createdAt ?? now).getTime() +
            (event.delayMinutes ?? 0) * 60_000,
        );
        let waitTime = 0;
        await this.repository.saveEta(
          event,
          route.stops.slice(0, travel.length).map((stop, index) => {
            const arrival = departed + travel[index] * 1000 + waitTime;
            const wait = Math.max(
              0,
              (stop.windowStart?.getTime() ?? arrival) - arrival,
            );
            waitTime += wait;
            return { ...stop, estimatedArrivalAt: new Date(arrival + wait) };
          }),
          now,
        );
      }
      return this.repository.finish(event, now);
    }
    if (event.eventType === 'DELIVERY_UNBOOKED_SUMMARY')
      return this.processUnbookedSummary(event, now);
    if (
      event.eventType === 'WORK_ORDER_ASSIGNED' ||
      event.eventType === 'QC_REWORK_REQUIRED' ||
      event.eventType === 'PRODUCTION_INCIDENT_RESOLVED'
    )
      return this.processJewelerNotice(event, now);
    const order = await this.orders.getContext(event.orderId);
    if (event.eventType === 'ORDER_IN_PRODUCTION')
      return this.processInProduction(event, order, now);
    if (event.eventType.startsWith('CLAIM_'))
      return this.processClaim(event, order, now);
    if (event.eventType === 'DELIVERY_UNBOOKED_ESCALATION')
      return this.processUnbookedEscalation(event, order, now);
    const stop = () => this.repository.finish(event, now);
    const wait = (minutes: number) =>
      this.repository.defer(event, new Date(now.getTime() + minutes * 60_000));
    if (
      event.eventType === 'DELIVERY_PICKUP_READY' &&
      order.fulfillmentMode === 'DELIVERY' &&
      order.status === 'READY_FOR_HANDOVER'
    )
      return wait(5);
    const delivery = order.fulfillmentMode === 'DELIVERY';
    if (
      (order.fulfillmentMode !== 'PICKUP' &&
        !(
          delivery &&
          [
            'PICKUP_READY_EMAIL',
            'PICKUP_INVOICE_EMAIL',
            'DELIVERY_DATE_CONFIRMED',
            'DELIVERY_REMINDER_D3',
            'DELIVERY_REMINDER_D1',
            'DELIVERY_PAYMENT_CUTOFF',
            'DELIVERY_HOLD_REMINDER',
            'DELIVERY_FAILED_EMAIL',
            'DELIVERY_REBOOK_EMAIL',
            'DELIVERY_DEPARTED_EMAIL',
            'DELIVERY_ETA_NEAR',
            'DELIVERY_ETA_CHANGED',
          ].includes(event.eventType)
        )) ||
      ['CANCELLED', 'EXPIRED_UNPAID'].includes(order.status)
    )
      return stop();
    if (order.pickupBlocked && event.eventType !== 'PICKUP_INVOICE_EMAIL')
      return wait(5);
    if (event.eventType === 'DELIVERY_PAYMENT_CUTOFF')
      return this.processDeliveryCutoff(event, order, now);
    if (event.eventType === 'DELIVERY_HOLD_REMINDER')
      return this.processHoldReminder(event, order, now);
    if (event.eventType === 'PICKUP_INVOICE_EMAIL') {
      if (!order.invoiceIssued || !order.invoiceNumber) return wait(5);
      const message = this.base(event, order);
      if (!message) return wait(30);
      await this.delivery.enqueue({
        ...message,
        notificationType: 'FINAL_INVOICE_ISSUED',
        variables: {
          orderCode: order.orderNumber,
          invoiceNumber: order.invoiceNumber,
          actionPath: '/orders/' + order.orderId,
        },
      });
      return stop();
    }
    if (
      order.status === 'COMPLETED' ||
      (await this.repository.hasHandover(order.orderId))
    )
      return stop();
    if (
      order.status === 'IN_PRODUCTION' &&
      event.eventType === 'PICKUP_READY_EMAIL' &&
      order.finalConfirmationId
    ) {
      try {
        const ready = await this.orders.markReady({
          orderId: order.orderId,
          finalConfirmationId: order.finalConfirmationId,
        });
        if (ready.status !== 'READY_FOR_HANDOVER') return wait(5);
      } catch (error: unknown) {
        if (error instanceof ConflictException) return wait(5);
        throw error;
      }
    } else if (order.status !== 'READY_FOR_HANDOVER') return wait(5);

    const orderCode = order.orderNumber;
    const variables = {
      orderCode,
      ringLabel: 'nhẫn trong đơn ' + orderCode,
      actionPath: '/orders/' + order.orderId,
    };
    if (event.eventType === 'PICKUP_REVIEW_30') {
      await this.repository.openReview(event, now);
      const managerEmail = await this.settings.managerAlertEmail();
      if (managerEmail)
        await this.delivery.enqueue({
          dedupeKey: event.eventType + ':' + order.orderId,
          notificationType: 'UNCLAIMED_MANAGER_REVIEW',
          recipientEmail: managerEmail,
          referenceType: 'ORDER',
          referenceId: order.orderId,
          variables: {
            ...variables,
            actionPath: '/admin/orders/' + order.orderId,
          },
        });
      return stop();
    }
    if (
      event.eventType === 'UNCLAIMED_EXTENSION_REVIEW' ||
      event.eventType === 'UNCLAIMED_EXTENSION_REMINDER'
    ) {
      // A later Manager decision or a re-scheduled extension supersedes this event.
      const extension =
        await this.repository.findCurrentUnclaimedExtension(event);
      if (!extension) return stop();
      const dedupeKey =
        event.dedupeKey ?? event.eventType + ':' + order.orderId;
      if (event.eventType === 'UNCLAIMED_EXTENSION_REVIEW') {
        const managerEmail = await this.settings.managerAlertEmail();
        if (managerEmail)
          await this.delivery.enqueue({
            dedupeKey,
            notificationType: 'UNCLAIMED_MANAGER_REVIEW',
            recipientEmail: managerEmail,
            referenceType: 'ORDER',
            referenceId: order.orderId,
            variables: {
              ...variables,
              actionPath: '/admin/orders/' + order.orderId,
            },
          });
        return stop();
      }
      const notice = this.base(event, order);
      if (!notice) return wait(30);
      // Without a stored deadline there is nothing to tell the customer.
      if (!extension.extendedUntil) return stop();
      await this.delivery.enqueue({
        ...notice,
        dedupeKey,
        notificationType: 'UNCLAIMED_EXTENSION_REMINDER',
        variables: {
          ...variables,
          extendedUntil: new Intl.DateTimeFormat('vi-VN', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            timeZone: 'Asia/Ho_Chi_Minh',
          }).format(extension.extendedUntil),
        },
      });
      return stop();
    }
    const message = this.base(event, order);
    if (!message) return wait(30);

    if (
      event.eventType === 'DELIVERY_ETA_NEAR' ||
      event.eventType === 'DELIVERY_ETA_CHANGED'
    ) {
      const arrival = await this.repository.getCurrentEta(event);
      const minutes = arrival && (arrival.getTime() - now.getTime()) / 60_000;
      if (
        !event.stopId ||
        !arrival ||
        minutes === undefined ||
        minutes <= 0 ||
        (event.eventType === 'DELIVERY_ETA_NEAR' &&
          (minutes < 30 || minutes > 60))
      )
        return stop();
      await this.delivery.enqueue({
        ...message,
        dedupeKey:
          event.eventType === 'DELIVERY_ETA_NEAR'
            ? 'DELIVERY_ETA_NEAR:' + event.stopId
            : (event.dedupeKey ?? event.id),
        notificationType: event.eventType,
        variables: {
          orderCode,
          actionPath: variables.actionPath,
          estimatedArrival: new Intl.DateTimeFormat('vi-VN', {
            hour: '2-digit',
            minute: '2-digit',
            timeZone: 'Asia/Ho_Chi_Minh',
          }).format(arrival),
        },
      });
      return stop();
    }
    if (event.eventType === 'DELIVERY_DEPARTED_EMAIL') {
      if (
        !event.deliveryId ||
        !event.tripId ||
        !(await this.repository.isTripPublished(event.tripId))
      )
        return stop();
      await this.delivery.enqueue({
        ...message,
        dedupeKey: event.eventType + ':' + event.deliveryId,
        notificationType: 'DELIVERY_DEPARTED',
        variables: { orderCode, actionPath: variables.actionPath },
      });
      return stop();
    }
    if (event.eventType === 'DELIVERY_REBOOK_EMAIL') {
      // B5: a Store unschedule invites the customer to choose a new date for free.
      const storeUnscheduled =
        event.notice === 'STORE_UNSCHEDULED' && Boolean(event.deliveryDate);
      // 04b: so does the customer's own NOT_AVAILABLE answer to the D-1 window.
      const customerDeclined =
        event.notice === 'CUSTOMER_DECLINED' && Boolean(event.deliveryDate);
      if (!event.deliveryId) {
        // A booking without a delivery attempt yet: only the invitation, no rebook bookkeeping.
        if (storeUnscheduled)
          await this.delivery.enqueue({
            ...message,
            dedupeKey: event.dedupeKey ?? event.eventType + ':' + event.id,
            notificationType: 'DELIVERY_STORE_UNSCHEDULED',
            variables: {
              orderCode,
              deliveryDate: event.deliveryDate ?? '',
              actionPath: variables.actionPath,
            },
          });
        return stop();
      }
      const notice = await this.delivery.enqueue({
        ...message,
        dedupeKey: event.dedupeKey ?? event.eventType + ':' + event.deliveryId,
        notificationType: storeUnscheduled
          ? 'DELIVERY_STORE_UNSCHEDULED'
          : customerDeclined
            ? 'DELIVERY_DECLINED_REBOOK'
            : 'DELIVERY_REBOOK',
        variables: {
          orderCode,
          actionPath: variables.actionPath,
          ...((storeUnscheduled || customerDeclined) && {
            deliveryDate: event.deliveryDate ?? '',
          }),
        },
      });
      const status = await this.delivery.status(
        notice.notificationId,
        order.orderId,
      );
      const sentAt = status.sentAt && new Date(status.sentAt);
      if (!sentAt || !Number.isFinite(sentAt.getTime()))
        return wait(status.status === 'FAILED' ? 30 : 2);
      return this.repository.markRedeliveryInvitationSent(event, sentAt);
    }
    if (event.eventType === 'DELIVERY_FAILED_EMAIL') {
      if (!event.deliveryId) return stop();
      await this.delivery.enqueue({
        ...message,
        dedupeKey: 'DELIVERY_FAILED:' + event.deliveryId,
        notificationType: 'DELIVERY_FAILED',
        variables: { orderCode, actionPath: variables.actionPath },
      });
      return stop();
    }
    if (
      event.eventType === 'DELIVERY_DATE_CONFIRMED' ||
      event.eventType === 'DELIVERY_REMINDER_D3' ||
      event.eventType === 'DELIVERY_REMINDER_D1'
    ) {
      if (!event.appointmentId) return stop();
      const date = await this.repository.getCurrentDeliveryDate(
        order.orderId,
        event.appointmentId,
      );
      if (!date) return stop();
      // B2: the confirmation states the hold deadline of the booking.
      const hold =
        event.eventType === 'DELIVERY_DATE_CONFIRMED'
          ? await this.repository.getDeliveryCutoff(
              order.orderId,
              event.appointmentId,
            )
          : undefined;
      if (
        event.eventType === 'DELIVERY_REMINDER_D1' &&
        (!event.timeWindow ||
          !(await this.repository.isDeliveryWindowCurrent(event)))
      )
        return stop();
      if (
        event.eventType === 'DELIVERY_REMINDER_D3' &&
        new Date(Date.parse(this.calendar.localDay(now)) + 3 * 86_400_000)
          .toISOString()
          .slice(0, 10) !== date
      )
        return stop();
      const notice = await this.delivery.enqueue({
        ...message,
        dedupeKey:
          (event.dedupeKey ?? event.eventType + ':' + event.appointmentId) +
          (event.noticeAttempt ? ':retry:' + event.noticeAttempt : ''),
        notificationType: event.eventType,
        variables: {
          orderCode,
          deliveryDate: date,
          actionPath:
            event.eventType === 'DELIVERY_REMINDER_D1'
              ? deliveryWindowNoticePath(order.orderId, event.id)
              : variables.actionPath,
          ...(event.timeWindow && { timeWindow: event.timeWindow }),
          ...(hold &&
            hold.cutoffAt > now && {
              holdDeadline: VIETNAM_DATE_TIME.format(hold.cutoffAt),
            }),
        },
      });
      if (event.eventType === 'DELIVERY_REMINDER_D1') {
        const status = await this.delivery.status(
          notice.notificationId,
          order.orderId,
        );
        if (status.status === 'FAILED')
          return this.repository.markDeliveryWindowFailed(event, now);
        const sentAt = status.sentAt && new Date(status.sentAt);
        if (!sentAt || !Number.isFinite(sentAt.getTime())) return wait(2);
        return this.repository.markDeliveryWindowSent(event, sentAt);
      }
      return stop();
    }
    if (
      event.eventType === 'PICKUP_READY_EMAIL' ||
      event.eventType === 'DELIVERY_PICKUP_READY'
    ) {
      const queued = await this.delivery.enqueue({
        ...message,
        notificationType:
          event.eventType === 'DELIVERY_PICKUP_READY'
            ? // 04b: Store pickup after the last allowed decline, not after two failed attempts.
              event.notice === 'DECLINE_LIMIT'
              ? 'DELIVERY_DECLINE_PICKUP_READY'
              : 'DELIVERY_PICKUP_READY'
            : 'QC_PASSED_READY_TO_SCHEDULE',
        variables,
      });
      const status = await this.delivery.status(
        queued.notificationId,
        order.orderId,
      );
      if (!status.sentAt) return wait(status.status === 'FAILED' ? 30 : 2);
      const sentAt = new Date(status.sentAt);
      if (Number.isNaN(sentAt.getTime())) return wait(5);
      const contactTime =
        this.config.get<string>('operations.deliveryRouting.contactTime') ??
        '16:30';
      const cutoff = new Date(
        this.calendar.localDay(sentAt) + 'T' + contactTime + ':00+07:00',
      );
      return this.repository.markInvitationSent(
        event,
        queued.notificationId,
        sentAt,
        !delivery,
        delivery
          ? new Date(Math.max(sentAt.getTime(), cutoff.getTime()))
          : undefined,
      );
    }
    const reminderDay = event.eventType.split('_').at(-1) ?? '';
    await this.delivery.enqueue({
      ...message,
      notificationType: 'UNCLAIMED_REMINDER',
      variables: { ...variables, reminderDay },
    });
    return stop();
  }

  private async processClaim(
    event: PickupEmailEvent,
    order: GetPickupOrderContextResponse,
    now: Date,
  ) {
    if (
      !event.claimId ||
      order.status !== 'COMPLETED' ||
      !(await this.repository.hasUnclaimedRing(event.claimId, event.orderId))
    ) {
      return this.repository.finish(event, now);
    }
    const wait = (minutes: number) =>
      this.repository.defer(event, new Date(now.getTime() + minutes * 60_000));
    const reference = {
      dedupeKey: event.eventType + ':' + event.claimId,
      referenceType: 'ORDER',
      referenceId: order.orderId,
    };
    const variables = {
      orderCode: order.orderNumber,
      actionPath: '/claims/' + event.claimId,
    };
    if (event.eventType === 'CLAIM_PICKUP_REVIEW_30') {
      await this.repository.openReview(event, now);
      const managerEmail = await this.settings.managerAlertEmail();
      if (managerEmail)
        await this.delivery.enqueue({
          ...reference,
          recipientEmail: managerEmail,
          notificationType: 'CLAIM_PICKUP_MANAGER_REVIEW',
          variables: {
            ...variables,
            actionPath: '/admin/claims/' + event.claimId,
          },
        });
      return this.repository.finish(event, now);
    }
    if (!order.recipientEmail || !order.orderNumber) return wait(30);
    const destination = {
      ...reference,
      recipientEmail: order.recipientEmail,
      recipientCustomerIdentityId: order.ownerIdentityId,
    };
    if (event.eventType === 'CLAIM_READY_EMAIL') {
      const queued = await this.delivery.enqueue({
        ...destination,
        notificationType: 'CLAIM_SERVICE_READY',
        variables,
      });
      const status = await this.delivery.status(
        queued.notificationId,
        order.orderId,
      );
      const sentAt = status.sentAt && new Date(status.sentAt);
      if (!sentAt || Number.isNaN(sentAt.getTime()))
        return wait(status.status === 'FAILED' ? 30 : 2);
      return this.repository.markInvitationSent(
        event,
        queued.notificationId,
        sentAt,
      );
    }
    await this.delivery.enqueue({
      ...destination,
      notificationType: 'CLAIM_PICKUP_REMINDER',
      variables: {
        ...variables,
        reminderDay: event.eventType.split('_').at(-1) ?? '',
      },
    });
    return this.repository.finish(event, now);
  }

  private async processDeliveryCutoff(
    event: PickupEmailEvent,
    order: GetPickupOrderContextResponse,
    now: Date,
  ) {
    if (!event.appointmentId) return this.repository.finish(event, now);
    const schedule = await this.repository.getDeliveryCutoff(
      order.orderId,
      event.appointmentId,
    );
    if (!schedule) return this.repository.finish(event, now);
    if (schedule.cutoffAt > now)
      return this.repository.defer(event, schedule.cutoffAt);
    const result = await this.orders.checkDeliveryPaymentCutoff({
      orderId: order.orderId,
      cutoffAt: schedule.cutoffAt.toISOString(),
      deliveryId: schedule.deliveryId,
    });
    if (result.outcome === 'PAID_IN_TIME') {
      return this.repository.settleDeliveryCutoff(event, now, true);
    }
    if (result.outcome === 'ORDER_UNAVAILABLE')
      return this.repository.finish(event, now);
    const retryAt = new Date(now.getTime() + 5 * 60_000);
    if (result.outcome !== 'UNPAID_AT_CUTOFF')
      return this.repository.defer(event, retryAt);
    const message = this.base(event, order);
    if (!message) return this.repository.defer(event, retryAt);
    await this.delivery.enqueue({
      ...message,
      dedupeKey: 'DELIVERY_DATE_RELEASED:' + event.appointmentId,
      notificationType: 'DELIVERY_DATE_RELEASED',
      variables: {
        orderCode: order.orderNumber,
        deliveryDate: schedule.date,
        actionPath: '/orders/' + order.orderId,
      },
    });
    return this.repository.settleDeliveryCutoff(event, now, false);
  }

  /**
   * B2: 12 hours before the hold deadline, remind a customer whose booking is not fully paid yet.
   * Once per unpaid cycle: a reschedule during the cycle keeps the same notification key.
   */
  private async processHoldReminder(
    event: PickupEmailEvent,
    order: GetPickupOrderContextResponse,
    now: Date,
  ) {
    if (!event.appointmentId) return this.repository.finish(event, now);
    const hold = await this.repository.getDeliveryCutoff(
      order.orderId,
      event.appointmentId,
    );
    // Rescheduled, released or already past its deadline: nothing to remind.
    if (!hold || hold.cutoffAt <= now)
      return this.repository.finish(event, now);
    const payment = await this.orders.checkDeliveryPaymentCutoff({
      orderId: order.orderId,
      cutoffAt: new Date(
        now.getTime() - HOLD_REMINDER_PAYMENT_MARGIN_MS,
      ).toISOString(),
      deliveryId: hold.deliveryId,
    });
    if (
      payment.outcome === 'PAID_IN_TIME' ||
      payment.outcome === 'ORDER_UNAVAILABLE'
    )
      return this.repository.finish(event, now);
    if (payment.outcome !== 'UNPAID_AT_CUTOFF')
      return this.repository.defer(
        event,
        new Date(Math.min(now.getTime() + 5 * 60_000, hold.cutoffAt.getTime())),
      );
    const message = this.base(event, order);
    if (!message)
      return this.repository.defer(
        event,
        new Date(now.getTime() + 30 * 60_000),
      );
    await this.delivery.enqueue({
      ...message,
      dedupeKey:
        'DELIVERY_HOLD_REMINDER:' +
        order.orderId +
        ':' +
        (hold.holdStartedAt ?? hold.cutoffAt).getTime(),
      notificationType: 'DELIVERY_HOLD_REMINDER',
      variables: {
        orderCode: order.orderNumber,
        deliveryDate: hold.date,
        holdDeadline: VIETNAM_DATE_TIME.format(hold.cutoffAt),
        actionPath: '/orders/' + order.orderId,
      },
    });
    return this.repository.finish(event, now);
  }

  private unbookedClockEnabled() {
    return this.config.get<boolean>('operations.unbookedClockEnabled') === true;
  }

  /** B11: one Manager email for an order flagged after 30 days without a valid booking. */
  private async processUnbookedEscalation(
    event: PickupEmailEvent,
    order: GetPickupOrderContextResponse,
    now: Date,
  ) {
    if (!this.unbookedClockEnabled())
      return this.repository.defer(
        event,
        new Date(now.getTime() + 60 * 60_000),
      );
    const managerEmail = await this.settings.managerAlertEmail();
    if (
      managerEmail &&
      order.orderNumber &&
      order.fulfillmentMode === 'DELIVERY' &&
      order.status === 'READY_FOR_HANDOVER'
    )
      await this.delivery.enqueue({
        dedupeKey: 'DELIVERY_UNBOOKED_ESCALATION:' + order.orderId,
        notificationType: 'DELIVERY_UNBOOKED_MANAGER_REVIEW',
        recipientEmail: managerEmail,
        referenceType: 'ORDER',
        referenceId: order.orderId,
        variables: {
          orderCode: order.orderNumber,
          waitingDays: String(event.waitingDays ?? 30),
          actionPath: '/admin/orders/' + order.orderId,
        },
      });
    return this.repository.finish(event, now);
  }

  /** B11: the first-run backfill sends one summary instead of one email per order. */
  private async processUnbookedSummary(event: PickupEmailEvent, now: Date) {
    if (!this.unbookedClockEnabled())
      return this.repository.defer(
        event,
        new Date(now.getTime() + 60 * 60_000),
      );
    const managerEmail = await this.settings.managerAlertEmail();
    if (managerEmail && event.orderCount)
      await this.delivery.enqueue({
        dedupeKey: event.dedupeKey ?? 'DELIVERY_UNBOOKED_SUMMARY:' + event.id,
        notificationType: 'DELIVERY_UNBOOKED_MANAGER_SUMMARY',
        recipientEmail: managerEmail,
        variables: {
          orderCount: String(event.orderCount),
          actionPath: UNBOOKED_OVERDUE_ADMIN_PATH,
        },
      });
    return this.repository.finish(event, now);
  }

  /**
   * Phase 5 staff inbox notice (no email): to the jeweler user id stored from the Work Order
   * assignment. An event without that data is dropped, never sent to a role.
   */
  private async processJewelerNotice(event: PickupEmailEvent, now: Date) {
    const { jewelerUserId, workOrderId, workOrderNo, dedupeKey } = event;
    if (jewelerUserId && workOrderId && workOrderNo && dedupeKey)
      await this.delivery.enqueue({
        dedupeKey,
        notificationType: event.eventType as
          | 'WORK_ORDER_ASSIGNED'
          | 'QC_REWORK_REQUIRED'
          | 'PRODUCTION_INCIDENT_RESOLVED',
        recipientUserId: jewelerUserId,
        referenceType: 'WORK_ORDER',
        referenceId: workOrderId,
        variables: { workOrderNo },
      });
    return this.repository.finish(event, now);
  }

  /** Phase 5 customer inbox notice (no email) to the order owner's customer identity. */
  private async processInProduction(
    event: PickupEmailEvent,
    order: GetPickupOrderContextResponse,
    now: Date,
  ) {
    if (
      order.orderNumber &&
      order.ownerIdentityId &&
      !['CANCELLED', 'EXPIRED_UNPAID'].includes(order.status)
    )
      await this.delivery.enqueue({
        dedupeKey: event.dedupeKey ?? 'ORDER_IN_PRODUCTION:' + order.orderId,
        notificationType: 'ORDER_IN_PRODUCTION',
        recipientCustomerIdentityId: order.ownerIdentityId,
        referenceType: 'ORDER',
        referenceId: order.orderId,
        variables: {
          orderCode: order.orderNumber,
          actionPath: '/orders/' + order.orderId,
        },
      });
    return this.repository.finish(event, now);
  }

  private base(
    event: PickupEmailEvent,
    order: GetPickupOrderContextResponse,
  ):
    | Omit<EnqueueNotificationRequest, 'notificationType' | 'variables'>
    | undefined {
    if (!order.recipientEmail || !order.orderNumber) return undefined;
    return {
      dedupeKey: event.eventType + ':' + order.orderId,
      recipientEmail: order.recipientEmail,
      recipientCustomerIdentityId: order.ownerIdentityId,
      referenceType: 'ORDER',
      referenceId: order.orderId,
    };
  }
}
