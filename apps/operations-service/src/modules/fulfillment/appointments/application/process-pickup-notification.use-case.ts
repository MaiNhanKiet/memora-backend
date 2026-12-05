import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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
  ) {}

  get configured() {
    return this.delivery.configured;
  }

  async process(event: PickupEmailEvent, now = new Date()) {
    const order = await this.orders.getContext(event.orderId);
    if (event.eventType.startsWith('CLAIM_'))
      return this.processClaim(event, order, now);
    const stop = () => this.repository.finish(event, now);
    const wait = (minutes: number) =>
      this.repository.defer(event, new Date(now.getTime() + minutes * 60_000));
    if (
      order.fulfillmentMode !== 'PICKUP' ||
      ['CANCELLED', 'EXPIRED_UNPAID'].includes(order.status)
    )
      return stop();
    if (order.pickupBlocked && event.eventType !== 'PICKUP_INVOICE_EMAIL')
      return wait(5);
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
    if (event.eventType === 'PICKUP_READY_EMAIL') {
      const queued = await this.delivery.enqueue({
        ...message,
        notificationType: 'QC_PASSED_READY_TO_SCHEDULE',
        variables,
      });
      const status = await this.delivery.status(
        queued.notificationId,
        order.orderId,
      );
      if (!status.sentAt) return wait(status.status === 'FAILED' ? 30 : 2);
      const sentAt = new Date(status.sentAt);
      if (Number.isNaN(sentAt.getTime())) return wait(5);
      return this.repository.markInvitationSent(
        event,
        queued.notificationId,
        sentAt,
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
