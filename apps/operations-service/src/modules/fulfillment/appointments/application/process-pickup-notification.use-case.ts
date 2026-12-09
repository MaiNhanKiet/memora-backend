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
    const order = await this.orders.getContext(event.orderId);
    if (event.eventType.startsWith('CLAIM_'))
      return this.processClaim(event, order, now);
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
      const managerEmail = this.config.get<string>(
        'operations.pickupManagerEmail',
      );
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
        const managerEmail = this.config.get<string>(
          'operations.pickupManagerEmail',
        );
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
      if (!event.deliveryId) return stop();
      const notice = await this.delivery.enqueue({
        ...message,
        dedupeKey: event.dedupeKey ?? event.eventType + ':' + event.deliveryId,
        notificationType: 'DELIVERY_REBOOK',
        variables: { orderCode, actionPath: variables.actionPath },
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
          actionPath: variables.actionPath,
          ...(event.timeWindow && { timeWindow: event.timeWindow }),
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
            ? 'DELIVERY_PICKUP_READY'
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
      const managerEmail = this.config.get<string>(
        'operations.pickupManagerEmail',
      );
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
