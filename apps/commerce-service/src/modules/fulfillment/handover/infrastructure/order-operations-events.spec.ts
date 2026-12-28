import type { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import { ListOrderOperationsEventsUseCase } from '../application/order-operations-events';
import { PrismaOrderOperationsEventsReader } from './prisma-order-operations-events.reader';

const ORDER = '11111111-1111-4111-8111-111111111111';
const at = (time: string) => new Date(`2026-12-${time}:00.000Z`);

describe('order-list-actions: Operations milestones of one order', () => {
  it('lists lock, QC, delivery attempts and handover, oldest first, codes only', async () => {
    const prisma = {
      design_locks: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ locked_at: at('01T08:00'), lock_version: 1 }]),
      },
      qc_results: {
        findMany: jest.fn().mockResolvedValue([
          { inspected_at: at('05T08:00'), result: 'FAIL', qc_type: 'FINAL' },
          { inspected_at: at('06T08:00'), result: 'PASS', qc_type: 'FINAL' },
        ]),
      },
      deliveries: {
        findMany: jest.fn().mockResolvedValue([
          {
            attempt_no: 1,
            out_for_delivery_at: at('08T02:00'),
            failed_at: at('08T05:00'),
            failure_reason: 'RECIPIENT_ABSENT',
            delivered_at: null,
          },
          {
            attempt_no: 2,
            out_for_delivery_at: at('10T02:00'),
            failed_at: null,
            failure_reason: null,
            delivered_at: at('10T04:00'),
          },
        ]),
      },
      handover_records: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            { completed_at: at('10T04:00'), handover_type: 'SALE_DELIVERY' },
          ]),
      },
    };
    const useCase = new ListOrderOperationsEventsUseCase(
      new PrismaOrderOperationsEventsReader(
        prisma as unknown as LegacyPrismaService,
      ),
    );
    const { events } = await useCase.execute({ orderId: ORDER });
    expect(events.map(({ type, detail }) => [type, detail])).toEqual([
      ['PRODUCTION_LOCKED', 'v1'],
      ['QC_FAILED', 'FINAL'],
      ['QC_PASSED', 'FINAL'],
      ['OUT_FOR_DELIVERY', 'ATTEMPT_1'],
      ['DELIVERY_FAILED', 'RECIPIENT_ABSENT'],
      ['OUT_FOR_DELIVERY', 'ATTEMPT_2'],
      ['DELIVERED', 'ATTEMPT_2'],
      ['HANDED_OVER', 'SALE_DELIVERY'],
    ]);
  });
});
