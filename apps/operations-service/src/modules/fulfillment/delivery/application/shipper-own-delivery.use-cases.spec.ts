import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type {
  GetOrderProductionContextResponse,
  VerifiedActor,
} from '@app/contracts';
import type { OrderMilestones } from '../../../shared/order-milestones/order-milestones.port';
import type { SystemConfigurationReader } from '../../../shared/system-configurations/system-configuration.reader';
import type { DeliveryFeasibility } from '../../appointments/application/delivery-feasibility.port';
import type { DeliveryStaffAuthorization } from './delivery.repository';
import type {
  DeliveryTripRepository,
  ShipperDeliveryRecord,
} from './delivery-trip.repository';
import { DeliveryTripUseCases } from './delivery-trip.use-cases';
import type { DeliveryUseCases } from './delivery.use-cases';

const DELIVERY = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const ORDER = '11111111-1111-4111-8111-111111111111';
const SHIPPER = '77777777-7777-4777-8777-777777777777';
const ACTOR = {} as VerifiedActor;

const record: ShipperDeliveryRecord = {
  delivery: {
    deliveryId: DELIVERY,
    orderId: ORDER,
    attemptNo: 1,
    status: 'OUT_FOR_DELIVERY',
    area: { ward: 'Phường Bến Thành', district: 'Quận 1' },
    piiHidden: false,
  },
  appliedRequests: [],
  ringItemIds: ['ring-a', 'ring-b'],
};

function setup(orders: Partial<OrderMilestones>) {
  const trips = {
    getShipperDelivery: jest.fn().mockResolvedValue(record),
    listShipperHistory: jest.fn().mockResolvedValue({ trips: [], total: 0 }),
  };
  const useCases = new DeliveryTripUseCases(
    trips as unknown as DeliveryTripRepository,
    {} as DeliveryStaffAuthorization,
    orders as OrderMilestones,
    {} as DeliveryFeasibility,
    {} as DeliveryUseCases,
    {} as SystemConfigurationReader,
  );
  return { useCases, trips };
}

describe('Plan C own delivery: Commerce facts', () => {
  it('D-RING/D-B1: rings carry material and size only; the mode change is KNOWN', async () => {
    const production = {
      items: [
        {
          ringItemId: 'ring-b',
          materialName: 'Vàng 18K',
          targetSize: 12,
          templateName: 'Classic',
        },
        {
          ringItemId: 'ring-a',
          materialName: 'Bạch kim',
          targetSize: 9,
          templateName: 'Classic',
        },
      ],
    } as unknown as GetOrderProductionContextResponse;
    const { useCases } = setup({
      getProductionContext: jest.fn().mockResolvedValue(production),
      getContext: jest.fn().mockResolvedValue({
        fulfillmentModeChange: {
          originalMode: 'DELIVERY',
          changedAt: '2026-12-09T10:00:00.000Z',
          reason: 'DELIVERY_ATTEMPTS_EXHAUSTED',
        },
      }),
    });
    const detail = await useCases.getOwnDelivery(
      { actor: ACTOR, deliveryId: DELIVERY },
      SHIPPER,
    );
    expect(detail.rings).toEqual([
      { ringItemId: 'ring-b', itemNo: 1, materialName: 'Vàng 18K', size: 12 },
      { ringItemId: 'ring-a', itemNo: 2, materialName: 'Bạch kim', size: 9 },
    ]);
    expect(detail.fulfillmentModeChange).toEqual({
      originalMode: 'DELIVERY',
      changedAt: '2026-12-09T10:00:00.000Z',
      reason: 'DELIVERY_ATTEMPTS_EXHAUSTED',
    });
    expect(detail.fulfillmentModeChangeStatus).toBe('KNOWN');
    expect(detail).not.toHaveProperty('ringItemIds');
  });

  it('D-B1: Commerce down keeps the read; the mode change is UNKNOWN and rings keep ids only', async () => {
    const down = () =>
      Promise.reject(new ServiceUnavailableException('Commerce down'));
    const { useCases } = setup({
      getProductionContext: jest.fn(down),
      getContext: jest.fn(down),
    });
    const detail = await useCases.getOwnDelivery(
      { actor: ACTOR, deliveryId: DELIVERY },
      SHIPPER,
    );
    expect(detail.rings).toEqual([
      { ringItemId: 'ring-a', itemNo: 1 },
      { ringItemId: 'ring-b', itemNo: 2 },
    ]);
    expect(detail.fulfillmentModeChange).toBeUndefined();
    expect(detail.fulfillmentModeChangeStatus).toBe('UNKNOWN');
    expect(detail.delivery.deliveryId).toBe(DELIVERY);
  });
});

describe('D-R3 own delivery history request', () => {
  it('reads the default range for the shipper', async () => {
    const { useCases, trips } = setup({});
    const result = await useCases.listOwnHistory(
      { actor: ACTOR, page: 2, limit: 10 },
      SHIPPER,
    );
    expect(trips.listShipperHistory).toHaveBeenCalledWith(
      expect.objectContaining({ shipperId: SHIPPER, page: 2, limit: 10 }),
    );
    expect(result.total).toBe(0);
    expect(result.from < result.to).toBe(true);
  });

  it('refuses a range older than 30 days and a limit above 50', async () => {
    const { useCases, trips } = setup({});
    await expect(
      useCases.listOwnHistory(
        { actor: ACTOR, from: '2020-01-01', page: 1, limit: 20 },
        SHIPPER,
      ),
    ).rejects.toThrow(BadRequestException);
    await expect(
      useCases.listOwnHistory({ actor: ACTOR, page: 1, limit: 51 }, SHIPPER),
    ).rejects.toThrow(BadRequestException);
    expect(trips.listShipperHistory).not.toHaveBeenCalled();
  });
});
