import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isUUID } from 'class-validator';
import type {
  ListUnbookedOverdueDeliveriesRequest,
  RecordUnbookedOverdueNoteRequest,
  UnbookedOverdueDelivery,
} from '@app/contracts';
import { bookingClockSeconds } from '../../shared/booking-clock/booking-clock';
import {
  UNBOOKED_DELIVERIES,
  type UnbookedDeliveryCase,
  type UnbookedDeliveryRepository,
} from './unbooked-delivery.repository';

export const UNBOOKED_NOTE_MAX_LENGTH = 1000;
const MAX_PAGE_SIZE = 100;
const INT32_MAX = 2_147_483_647;

export function toUnbookedOverdueDelivery(
  item: UnbookedDeliveryCase,
  now: Date,
): UnbookedOverdueDelivery {
  const seconds = Math.min(bookingClockSeconds(item.clock, now), INT32_MAX);
  return {
    orderId: item.orderId,
    startedAt: item.clock.startedAt.toISOString(),
    accumulatedSeconds: seconds,
    accumulatedDays: Math.floor(seconds / 86_400),
    running: Boolean(item.clock.runningSince),
    ...(item.clock.pausedReason && { pausedReason: item.clock.pausedReason }),
    escalatedAt: item.escalatedAt.toISOString(),
    ...(item.managerNote !== undefined && { managerNote: item.managerNote }),
    ...(item.managerNoteAt && {
      managerNoteAt: item.managerNoteAt.toISOString(),
    }),
    ...(item.managerNoteByUserId && {
      managerNoteByUserId: item.managerNoteByUserId,
    }),
    ...(item.lastBooking && {
      lastBooking: {
        appointmentId: item.lastBooking.appointmentId,
        date: item.lastBooking.date,
        status: item.lastBooking.status,
        bookedAt: item.lastBooking.bookedAt.toISOString(),
      },
    }),
  };
}

/**
 * B11 (Leader decision 09/12/2026): the Manager list of home deliveries without a valid booking
 * for 30 days, the Manager's note, and the daily clock scan (backfill, then escalation). The scan
 * writes and sends nothing while OPERATIONS_UNBOOKED_CLOCK_ENABLED is false. Nothing here cancels,
 * resells or changes the order.
 */
@Injectable()
export class UnbookedDeliveryUseCases {
  constructor(
    @Inject(UNBOOKED_DELIVERIES)
    private readonly repository: UnbookedDeliveryRepository,
    private readonly config: ConfigService,
  ) {}

  get clockEnabled(): boolean {
    return this.config.get<boolean>('operations.unbookedClockEnabled') === true;
  }

  async list({ page, limit }: ListUnbookedOverdueDeliveriesRequest) {
    if (
      !Number.isInteger(page) ||
      page < 1 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > MAX_PAGE_SIZE
    )
      throw new BadRequestException('Invalid page or limit');
    const now = new Date();
    const { items, total } = await this.repository.listOverdue(page, limit);
    return {
      items: items.map((item) => toUnbookedOverdueDelivery(item, now)),
      total,
    };
  }

  async recordNote(request: RecordUnbookedOverdueNoteRequest, actorId: string) {
    const note = request.note?.trim() ?? '';
    if (
      !isUUID(request.orderId) ||
      !isUUID(request.requestId) ||
      !note ||
      note.length > UNBOOKED_NOTE_MAX_LENGTH
    )
      throw new BadRequestException('Invalid unbooked delivery note');
    const now = new Date();
    const saved = await this.repository.recordNote({
      orderId: request.orderId.toLowerCase(),
      requestId: request.requestId.toLowerCase(),
      note,
      actorId,
      now,
    });
    return toUnbookedOverdueDelivery(saved, now);
  }

  /** Daily run: backfill first (one summary email), then flag the clocks that reached 30 days. */
  async scan(now = new Date()) {
    if (!this.clockEnabled) return undefined;
    const backfill = await this.repository.backfill(now);
    const escalated = await this.repository.escalate(now);
    return { ...backfill, escalated };
  }
}
