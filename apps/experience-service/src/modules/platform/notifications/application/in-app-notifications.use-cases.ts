import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isISO8601, isUUID } from 'class-validator';
import type {
  AnnounceDeliveryTripRequest,
  AnnounceDeliveryTripResponse,
  InAppNotification,
  ListOwnNotificationsResponse,
} from '@app/contracts';

export const IN_APP_NOTIFICATIONS = Symbol('IN_APP_NOTIFICATIONS');

export interface InAppNotificationsRepository {
  announceTrip(
    input: AnnounceDeliveryTripRequest,
  ): Promise<AnnounceDeliveryTripResponse>;
  list(
    userId: string,
    page: number,
    limit: number,
  ): Promise<ListOwnNotificationsResponse>;
  markRead(
    userId: string,
    notificationId: string,
    now: Date,
  ): Promise<InAppNotification | undefined>;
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
      !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(input.date) ||
      !isISO8601(input.date, { strict: true })
    )
      throw new BadRequestException('Invalid delivery trip announcement');
    return this.repository.announceTrip({
      tripId: input.tripId.toLowerCase(),
      shipperUserId: input.shipperUserId.toLowerCase(),
      date: input.date,
    });
  }

  list(userId: string, page: number, limit: number) {
    if (
      !Number.isInteger(page) ||
      page < 1 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100 ||
      (page - 1) * limit > 2_147_483_647
    )
      throw new BadRequestException('Invalid notifications pagination');
    return this.repository.list(userId, page, limit);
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
