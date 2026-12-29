import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { cutoffOf, dayOf } from '../../../shared/deliveries/delivery-days';
import {
  rejectRequest,
  REQUEST_ENDS,
} from '../../../shared/deliveries/delivery-requests';
import {
  toDeliveryRequest,
  WITH_DELIVERY,
  type RequestRow,
} from '../../../shared/deliveries/delivery-request-view';
import { sameDayDecision } from '../../../shared/deliveries/same-day';
import { vietnamDate } from '../../../shared/vietnam-day';
import type {
  AnswerTimes,
  OverdueRequests,
} from '../application/overdue-requests.port';
import { lockRequest, toDeliveredOrder } from './locked-request';

type End = OverdueRequests['end'];

@Injectable()
export class PrismaOverdueRequests implements OverdueRequests {
  constructor(private readonly prisma: PrismaService) {}

  async find(times: AnswerTimes, now: Date): Promise<string[]> {
    const rows = await this.prisma.delivery_requests.findMany({
      where: {
        OR: [
          { request_type: 'SAME_DAY', status: 'PENDING' },
          { status: 'PROPOSED', deliveries: { status: 'PROPOSED' } },
        ],
      },
      include: WITH_DELIVERY,
      orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
    });
    return rows
      .filter((row) => endOf(row, times, now) !== undefined)
      .map(({ id }) => id);
  }

  end(
    requestId: string,
    times: AnswerTimes,
    clock: () => Date,
  ): ReturnType<End> {
    return this.prisma.$transaction(async (tx) => {
      const { order, request } = await lockRequest(tx, { requestId });
      const now = clock();
      const replyNote = endOf(request, times, now);
      if (!replyNote) return undefined;
      await rejectRequest(tx, request, { replyNote, now });
      const ended = await tx.delivery_requests.findUniqueOrThrow({
        where: { id: requestId },
        include: WITH_DELIVERY,
      });
      return {
        order: toDeliveredOrder(order),
        request: toDeliveryRequest(ended, order.delivery_fee_vnd),
      };
    });
  }
}

/** What the customer reads, when the time for an answer is over. */
function endOf(
  { request_type, status, created_at, deliveries: offered }: RequestRow,
  { sameDayCutoffTime, cutoffTime }: AnswerTimes,
  now: Date,
): string | undefined {
  if (request_type === 'SAME_DAY') {
    const { until } = sameDayDecision(
      vietnamDate(created_at),
      sameDayCutoffTime,
    );
    return status === 'PENDING' && now >= until
      ? REQUEST_ENDS.NOT_DECIDED
      : undefined;
  }
  // The day the customer took has the end of its hold.
  const isOffered = status === 'PROPOSED' && offered?.status === 'PROPOSED';
  return isOffered && now >= cutoffOf(dayOf(offered.delivery_date), cutoffTime)
    ? REQUEST_ENDS.NOT_ANSWERED
    : undefined;
}
