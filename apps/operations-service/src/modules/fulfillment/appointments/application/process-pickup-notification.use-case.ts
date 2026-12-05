import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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
  ) {}

  get configured() {
    return this.delivery.configured;
  }

  async process(event: PickupEmailEvent, now = new Date()) {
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
    const message = this.base(event, order);
    if (!message) return wait(30);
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
        dedupeKey: event.eventType + ':' + event.deliveryId,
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
          !event.tripId ||
          !(await this.repository.isTripPublished(event.tripId)) ||
          new Date(Date.parse(this.calendar.localDay(now)) + 86_400_000)
            .toISOString()
            .slice(0, 10) !== date)
      )
        return stop();
      if (
        event.eventType === 'DELIVERY_REMINDER_D3' &&
        new Date(Date.parse(this.calendar.localDay(now)) + 3 * 86_400_000)
          .toISOString()
          .slice(0, 10) !== date
      )
        return stop();
      await this.delivery.enqueue({
        ...message,
        dedupeKey:
          event.dedupeKey ?? event.eventType + ':' + event.appointmentId,
        notificationType: event.eventType,
        variables: {
          orderCode,
          deliveryDate: date,
          actionPath: variables.actionPath,
          ...(event.timeWindow && { timeWindow: event.timeWindow }),
        },
      });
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
