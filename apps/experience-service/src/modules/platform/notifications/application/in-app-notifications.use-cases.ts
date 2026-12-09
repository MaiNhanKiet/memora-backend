import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isISO8601, isUUID } from 'class-validator';
import {
  SHIPPER_DELIVERY_CHANGE_TYPES,
  type AnnounceDeliveryTripRequest,
  type AnnounceDeliveryTripResponse,
  type AnnounceShipperDeliveryChangeRequest,
  type InAppNotification,
  type ListOwnNotificationsResponse,
  type MarkAllOwnNotificationsReadResponse,
} from '@app/contracts';

export const IN_APP_NOTIFICATIONS = Symbol('IN_APP_NOTIFICATIONS');

export interface InAppNotificationsRepository {
  announceTrip(
    input: AnnounceDeliveryTripRequest,
  ): Promise<AnnounceDeliveryTripResponse>;
  announceShipperChange(
    input: AnnounceShipperDeliveryChangeRequest,
  ): Promise<AnnounceDeliveryTripResponse>;
  list(
    userId: string,
    page: number,
    limit: number,
    unreadOnly: boolean,
  ): Promise<ListOwnNotificationsResponse>;
  markRead(
    userId: string,
    notificationId: string,
    now: Date,
  ): Promise<InAppNotification | undefined>;
  markAllRead(
    userId: string,
    now: Date,
  ): Promise<MarkAllOwnNotificationsReadResponse>;
}

const TRIP_DATE = /^(?!0000)\d{4}-\d{2}-\d{2}$/;

function isTripDate(value: string) {
  return TRIP_DATE.test(value) && isISO8601(value, { strict: true });
}

@Injectable()
export class InAppNotificationsUseCases {
  constructor(
    @Inject(IN_APP_NOTIFICATIONS)
    private readonly repository: InAppNotificationsRepository,
  ) {}

  announce(input: AnnounceDeliveryTripRequest) {
    if (
      !isUUID(input.tripId) ||
      !isUUID(input.shipperUserId) ||
      !isTripDate(input.date)
    )
      throw new BadRequestException('Invalid delivery trip announcement');
    return this.repository.announceTrip({
      tripId: input.tripId.toLowerCase(),
      shipperUserId: input.shipperUserId.toLowerCase(),
      date: input.date,
    });
  }

  announceShipperChange(input: AnnounceShipperDeliveryChangeRequest) {
    const revoked = input.changeType === 'DELIVERY_ASSIGNMENT_REVOKED';
    if (
      !SHIPPER_DELIVERY_CHANGE_TYPES.includes(input.changeType) ||
      !isUUID(input.tripId) ||
      !isUUID(input.shipperUserId) ||
      !isTripDate(input.date) ||
      (revoked
        ? !input.deliveryId || !isUUID(input.deliveryId)
        : input.deliveryId !== undefined && input.deliveryId !== '')
    )
      throw new BadRequestException('Invalid shipper delivery change');
    return this.repository.announceShipperChange({
      changeType: input.changeType,
      tripId: input.tripId.toLowerCase(),
      shipperUserId: input.shipperUserId.toLowerCase(),
      date: input.date,
      ...(revoked && { deliveryId: input.deliveryId?.toLowerCase() }),
    });
  }

  list(userId: string, page: number, limit: number, unreadOnly = false) {
    if (
      !Number.isInteger(page) ||
      page < 1 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100 ||
      (page - 1) * limit > 2_147_483_647
    )
      throw new BadRequestException('Invalid notifications pagination');
    return this.repository.list(userId, page, limit, unreadOnly);
  }

  /** Idempotent: a repeat marks nothing and returns 0. */
  markAllRead(userId: string) {
    return this.repository.markAllRead(userId, new Date());
  }

  async markRead(userId: string, notificationId: string) {
    if (!isUUID(notificationId))
      throw new BadRequestException('Invalid notification ID');
    const notification = await this.repository.markRead(
      userId,
      notificationId.toLowerCase(),
      new Date(),
    );
    if (!notification) throw new NotFoundException('Notification not found');
    return notification;
  }
}
