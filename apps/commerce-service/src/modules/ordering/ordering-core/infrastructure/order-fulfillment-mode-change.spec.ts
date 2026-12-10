import { BadRequestException, ConflictException } from '@nestjs/common';
import type { GetPickupOrderContextResponse } from '@app/contracts';
import { OrderHandoverUseCases } from '../application/order-handover.use-cases';
import {
  mapAdminOrderDetail,
  mapOrderDetail,
} from '../application/ordering.mapper';
import { PrismaOrderHandoverRepository } from './prisma-order-handover.repository';
import { toOrderDetailRecord } from './prisma-ordering.mappers';

const ORDER_ID = '3f6c2f0e-5a4b-4c1d-9a8e-1b2c3d4e5f60';
const DELIVERY_ID = '8b1d7c52-0f3a-4e6b-b7a9-5c4d3e2f1a00';

interface Row {
  fulfillment_mode: string;
  original_fulfillment_mode: string | null;
  fulfillment_mode_changed_at: Date | null;
  fulfillment_mode_change_reason: string | null;
  updated_at: Date | null;
}

function repositoryWith(row: Row) {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    orders: {
      findUnique: jest.fn(() => Promise.resolve(row)),
      update: jest.fn(({ data }: { data: Partial<Row> }) => {
        Object.assign(row, data);
        return Promise.resolve(row);
      }),
    },
  };
  const prisma = {
    $transaction: (callback: (client: typeof tx) => unknown) => callback(tx),
  };
  const repository = new PrismaOrderHandoverRepository(prisma as never);
  jest
    .spyOn(
      repository as unknown as { readContext: () => unknown },
      'readContext',
    )
    .mockImplementation(() =>
      Promise.resolve({
        status: 'READY_FOR_HANDOVER',
        fulfillmentMode: row.fulfillment_mode,
        finalPaymentSatisfied: true,
        invoiceIssued: true,
        pickupBlocked: false,
      } as unknown as GetPickupOrderContextResponse),
    );
  return repository;
}

const delivery = (): Row => ({
  fulfillment_mode: 'DELIVERY',
  original_fulfillment_mode: null,
  fulfillment_mode_changed_at: null,
  fulfillment_mode_change_reason: null,
  updated_at: null,
});

describe('B1 switch to Store pickup records the original mode', () => {
  it.each([
    'DELIVERY_ATTEMPTS_EXHAUSTED',
    'DELIVERY_DECLINES_EXHAUSTED',
  ] as const)(
    'first switch stores original mode, time and reason %s',
    async (reason) => {
      const row = delivery();
      await repositoryWith(row).switchDeliveryToPickup(ORDER_ID, reason);
      expect(row.fulfillment_mode).toBe('PICKUP');
      expect(row.original_fulfillment_mode).toBe('DELIVERY');
      expect(row.fulfillment_mode_changed_at).toBeInstanceOf(Date);
      expect(row.fulfillment_mode_change_reason).toBe(reason);
    },
  );

  it('an idempotent replay never overwrites the record', async () => {
    const row = delivery();
    const repository = repositoryWith(row);
    await repository.switchDeliveryToPickup(
      ORDER_ID,
      'DELIVERY_ATTEMPTS_EXHAUSTED',
    );
    const first = { ...row };
    await repository.switchDeliveryToPickup(
      ORDER_ID,
      'DELIVERY_DECLINES_EXHAUSTED',
    );
    expect(row).toEqual(first);
  });

  it('keeps an already recorded change when the update runs again', async () => {
    const row: Row = {
      ...delivery(),
      original_fulfillment_mode: 'DELIVERY',
      fulfillment_mode_changed_at: new Date('2026-12-01T00:00:00Z'),
      fulfillment_mode_change_reason: 'DELIVERY_ATTEMPTS_EXHAUSTED',
    };
    await repositoryWith(row).switchDeliveryToPickup(
      ORDER_ID,
      'DELIVERY_DECLINES_EXHAUSTED',
    );
    expect(row.fulfillment_mode_change_reason).toBe(
      'DELIVERY_ATTEMPTS_EXHAUSTED',
    );
    expect(row.fulfillment_mode_changed_at?.toISOString()).toBe(
      '2026-12-01T00:00:00.000Z',
    );
  });
});

describe('B1 use case reason', () => {
  function useCases() {
    const repository = {
      switchDeliveryToPickup: jest.fn().mockResolvedValue('READY_FOR_HANDOVER'),
    };
    const proofs = {
      checkDeliveryPickupFallback: jest.fn().mockResolvedValue({ ready: true }),
    };
    return {
      repository,
      proofs,
      useCases: new OrderHandoverUseCases(repository as never, proofs as never),
    };
  }
  const base = { orderId: ORDER_ID, deliveryId: DELIVERY_ID };

  it('passes the decline reason through', async () => {
    const { useCases: target, repository } = useCases();
    await target.switchReturnedDeliveryToPickup({
      ...base,
      reason: 'DELIVERY_DECLINES_EXHAUSTED',
    });
    expect(repository.switchDeliveryToPickup).toHaveBeenCalledWith(
      ORDER_ID,
      'DELIVERY_DECLINES_EXHAUSTED',
    );
  });

  it('defaults a missing reason to DELIVERY_ATTEMPTS_EXHAUSTED', async () => {
    const { useCases: target, repository } = useCases();
    await target.switchReturnedDeliveryToPickup(base);
    expect(repository.switchDeliveryToPickup).toHaveBeenCalledWith(
      ORDER_ID,
      'DELIVERY_ATTEMPTS_EXHAUSTED',
    );
  });

  it('rejects an unknown reason before touching the order', async () => {
    const { useCases: target, repository, proofs } = useCases();
    await expect(
      target.switchReturnedDeliveryToPickup({
        ...base,
        reason: 'OTHER' as never,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(proofs.checkDeliveryPickupFallback).not.toHaveBeenCalled();
    expect(repository.switchDeliveryToPickup).not.toHaveBeenCalled();
  });

  it('still requires the Operations proof', async () => {
    const { useCases: target, repository, proofs } = useCases();
    proofs.checkDeliveryPickupFallback.mockResolvedValue({ ready: false });
    await expect(
      target.switchReturnedDeliveryToPickup(base),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(repository.switchDeliveryToPickup).not.toHaveBeenCalled();
  });
});

describe('B1 read models expose fulfillmentModeChange', () => {
  const order = (extra: Record<string, unknown>) =>
    toOrderDetailRecord({
      id: ORDER_ID,
      order_no: 'ORD-1',
      status: 'READY_FOR_HANDOVER',
      source_plan_mode: 'N/A',
      fulfillment_mode: 'PICKUP',
      owner_customer_identity_id: ORDER_ID,
      payment_action_run_at: null,
      payment_action_retry_count: 0,
      order_cancellation_requests: [],
      quotes_orders_current_quote_idToquotes: null,
      ring_items: [],
      created_at: new Date('2026-12-01T00:00:00Z'),
      updated_at: new Date('2026-12-02T00:00:00Z'),
      original_fulfillment_mode: null,
      fulfillment_mode_changed_at: null,
      fulfillment_mode_change_reason: null,
      ...extra,
    } as never);

  it('maps a recorded change for the customer and the admin detail', () => {
    const record = order({
      original_fulfillment_mode: 'DELIVERY',
      fulfillment_mode_changed_at: new Date('2026-12-05T03:00:00Z'),
      fulfillment_mode_change_reason: 'DELIVERY_DECLINES_EXHAUSTED',
    });
    const expected = {
      originalMode: 'DELIVERY',
      changedAt: '2026-12-05T03:00:00.000Z',
      reason: 'DELIVERY_DECLINES_EXHAUSTED',
    };
    expect(mapOrderDetail(record).fulfillmentModeChange).toEqual(expected);
    expect(mapAdminOrderDetail(record).fulfillmentModeChange).toEqual(expected);
  });

  it('leaves it absent when the order was never switched', () => {
    const record = order({});
    expect(mapOrderDetail(record).fulfillmentModeChange).toBeUndefined();
    expect(mapAdminOrderDetail(record).fulfillmentModeChange).toBeUndefined();
  });
});
