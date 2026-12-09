import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '../../../../../../generated/prisma/client';
import {
  applyBookingClockTransition,
  type BookingClockState,
  type BookingClockTransition,
} from '../booking-clock';

export interface BookingClockRow {
  readonly order_id: string;
  readonly started_at: Date;
  readonly accumulated_seconds: number;
  readonly running_since: Date | null;
  readonly paused_reason: string | null;
  readonly ended_at: Date | null;
}

export function toBookingClockState(row: BookingClockRow): BookingClockState {
  return {
    startedAt: row.started_at,
    accumulatedSeconds: row.accumulated_seconds,
    runningSince: row.running_since ?? undefined,
    pausedReason:
      (row.paused_reason as BookingClockState['pausedReason']) ?? undefined,
    endedAt: row.ended_at ?? undefined,
  };
}

export function toBookingClockColumns(state: BookingClockState) {
  return {
    started_at: state.startedAt,
    accumulated_seconds: state.accumulatedSeconds,
    running_since: state.runningSince ?? null,
    paused_reason: state.pausedReason ?? null,
    ended_at: state.endedAt ?? null,
  };
}

/**
 * B11: applies a clock transition inside the caller's transaction (the booking, release,
 * unschedule, handover or pickup switch that causes it). Writes nothing while
 * OPERATIONS_UNBOOKED_CLOCK_ENABLED is false. A transition other than START on an order without a
 * clock does nothing: the first-run backfill computes that order from its history.
 */
@Injectable()
export class BookingClockRecorder {
  constructor(private readonly config: ConfigService) {}

  get enabled(): boolean {
    return this.config.get<boolean>('operations.unbookedClockEnabled') === true;
  }

  async record(
    tx: Prisma.TransactionClient,
    orderId: string,
    transition: BookingClockTransition,
    at: Date,
  ): Promise<void> {
    if (!this.enabled) return;
    const [row] = await tx.$queryRaw<BookingClockRow[]>`
      SELECT order_id, started_at, accumulated_seconds, running_since, paused_reason, ended_at
      FROM fulfillment.delivery_booking_clocks WHERE order_id = ${orderId}::uuid FOR UPDATE
    `;
    const next = applyBookingClockTransition(
      row && toBookingClockState(row),
      transition,
      at,
    );
    if (!next) return;
    if (!row) {
      await tx.delivery_booking_clocks.createMany({
        data: [
          {
            order_id: orderId,
            ...toBookingClockColumns(next),
            source: 'LIVE',
            updated_at: at,
          },
        ],
        skipDuplicates: true,
      });
      return;
    }
    await tx.delivery_booking_clocks.update({
      where: { order_id: orderId },
      data: { ...toBookingClockColumns(next), updated_at: new Date() },
    });
  }
}
