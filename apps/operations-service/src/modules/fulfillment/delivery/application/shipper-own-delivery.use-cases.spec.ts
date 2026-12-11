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

const STORE = {
  name: 'MEMORA Store',
  address: '7 Đ. D1, Tăng Nhơn Phú',
  latitude: 10.8412,
  longitude: 106.8099,
};
const PIN = { latitude: 10.7736, longitude: 106.7005 };

function setup(orders: Partial<OrderMilestones>) {
  const trips = {
    getShipperDelivery: jest.fn().mockResolvedValue(record),
    listShipperHistory: jest.fn().mockResolvedValue({ trips: [], total: 0 }),
    getShipperDashboard: jest.fn(),
    findDeliveryPoints: jest.fn().mockResolvedValue(new Map([[DELIVERY, PIN]])),
  };
  const routes = {
    store: jest.fn().mockReturnValue(STORE),
    route: jest.fn().mockResolvedValue({
      polyline: 'abc',
      distanceMeters: 43300,
      durationSeconds: 2880,
    }),
  };
  const useCases = new DeliveryTripUseCases(
    trips as unknown as DeliveryTripRepository,
    {} as DeliveryStaffAuthorization,
    orders as OrderMilestones,
    routes as unknown as DeliveryFeasibility,
    {} as DeliveryUseCases,
    {
      get: jest.fn().mockResolvedValue({ ROUTE_DEPARTURE_TIME: '08:00' }),
    } as unknown as SystemConfigurationReader,
  );
  return { useCases, trips, routes };
}

describe('Plan C own delivery: Commerce facts', () => {
  it('D-RING/D-B1: rings carry template name, material and size only (D-GAP-06); the mode change is KNOWN', async () => {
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
      {
        ringItemId: 'ring-b',
        itemNo: 1,
        materialName: 'Vàng 18K',
        size: 12,
        templateName: 'Classic',
      },
      {
        ringItemId: 'ring-a',
        itemNo: 2,
        materialName: 'Bạch kim',
        size: 9,
        templateName: 'Classic',
      },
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

describe('SHIP-MAP store, pinned points and route', () => {
  const trip = (status: string) => ({
    tripId: `trip-${status}`,
    date: '2026-12-11',
    shipperId: SHIPPER,
    capacity: 3,
    status,
    revision: 3,
    stops: [
      { deliveryId: DELIVERY, sequence: 1, packageCode: 'P', sealCode: 'S' },
    ],
  });

  it('adds the Store, each open stop point and the cached route of open trips', async () => {
    const { useCases, trips, routes } = setup({});
    trips.getShipperDashboard.mockResolvedValue({
      asOf: '2026-12-11T00:00:00.000Z',
      trips: [trip('PUBLISHED'), trip('CLOSED')],
    });
    const dashboard = await useCases.getOwnDashboard(
      { actor: ACTOR, from: '2026-12-11', to: '2026-12-17' },
      SHIPPER,
    );
    expect(dashboard.store).toEqual(STORE);
    const [open, closed] = dashboard.trips ?? [];
    expect(open.stops?.[0].location).toEqual(PIN);
    expect(open.routeGeometry).toMatchObject({
      polyline: 'abc',
      complete: true,
      missingStopCount: 0,
    });
    // DEL-BE-06: the cache key carries the points, so a moved pin gets a new route.
    expect(routes.route).toHaveBeenCalledWith(
      `trip-PUBLISHED:3:${PIN.latitude},${PIN.longitude}`,
      [PIN],
    );
    // DEL-BE-04: the configured departure time on the trip date, Vietnam time.
    expect(open.plannedDepartureAt).toBe('2026-12-11T01:00:00.000Z');
    // D3: a CLOSED trip shows no customer point and no route.
    expect(closed.stops?.[0].location).toBeUndefined();
    expect(closed.routeGeometry).toBeUndefined();
    expect(trips.findDeliveryPoints).toHaveBeenCalledWith([DELIVERY]);
  });

  it('keeps the dashboard when routing or the Store is not available', async () => {
    const { useCases, trips, routes } = setup({});
    routes.store.mockReturnValue(undefined);
    routes.route.mockResolvedValue(undefined);
    trips.getShipperDashboard.mockResolvedValue({
      asOf: '2026-12-11T00:00:00.000Z',
      trips: [trip('IN_PROGRESS')],
    });
    const dashboard = await useCases.getOwnDashboard(
      { actor: ACTOR, from: '2026-12-11', to: '2026-12-17' },
      SHIPPER,
    );
    expect(dashboard).not.toHaveProperty('store');
    expect(dashboard.trips?.[0]).not.toHaveProperty('routeGeometry');
    expect(dashboard.trips?.[0].stops?.[0].location).toEqual(PIN);
  });

  it('gives one delivery its point and the Store, but no point once PII is hidden', async () => {
    const orders = {
      getProductionContext: jest.fn().mockResolvedValue({ items: [] }),
      getContext: jest.fn().mockResolvedValue({}),
    };
    const { useCases, trips } = setup(orders);
    const detail = await useCases.getOwnDelivery(
      { actor: ACTOR, deliveryId: DELIVERY },
      SHIPPER,
    );
    expect(detail.delivery.location).toEqual(PIN);
    expect(detail.store).toEqual(STORE);

    trips.getShipperDelivery.mockResolvedValue({
      ...record,
      delivery: { ...record.delivery, piiHidden: true },
    });
    trips.findDeliveryPoints.mockClear();
    const hidden = await useCases.getOwnDelivery(
      { actor: ACTOR, deliveryId: DELIVERY },
      SHIPPER,
    );
    expect(hidden.delivery.location).toBeUndefined();
    expect(trips.findDeliveryPoints).not.toHaveBeenCalled();
  });
});

describe('D-GAP-02 business order numbers', () => {
  const ORDER_B = '22222222-2222-4222-8222-222222222222';
  const dashboard = () => ({
    asOf: '2026-12-11T00:00:00.000Z',
    deliveries: [
      { summary: { deliveryId: DELIVERY, orderId: ORDER }, recipient: {} },
    ],
    trips: [
      {
        tripId: 'trip-1',
        date: '2026-12-11',
        status: 'CLOSED',
        revision: 1,
        stops: [
          { deliveryId: DELIVERY, orderId: ORDER, sequence: 1 },
          { deliveryId: 'other', orderId: ORDER_B, sequence: 2 },
        ],
      },
    ],
  });

  it('adds orderNo to deliveries and stops with one Commerce call', async () => {
    const getOrderNumbers = jest
      .fn()
      .mockResolvedValue(new Map([[ORDER, 'ORD-1']]));
    const { useCases, trips } = setup({ getOrderNumbers });
    trips.getShipperDashboard.mockResolvedValue(dashboard());
    const result = await useCases.getOwnDashboard(
      { actor: ACTOR, from: '2026-12-11', to: '2026-12-17' },
      SHIPPER,
    );
    expect(getOrderNumbers).toHaveBeenCalledTimes(1);
    expect(getOrderNumbers).toHaveBeenCalledWith([ORDER, ORDER_B]);
    expect(result.deliveries?.[0].summary.orderNo).toBe('ORD-1');
    const [first, second] = result.trips?.[0].stops ?? [];
    expect(first.orderNo).toBe('ORD-1');
    expect(second).not.toHaveProperty('orderNo');
  });

  it('keeps the dashboard and the history when Commerce is down', async () => {
    const getOrderNumbers = jest
      .fn()
      .mockRejectedValue(new ServiceUnavailableException());
    const { useCases, trips } = setup({ getOrderNumbers });
    trips.getShipperDashboard.mockResolvedValue(dashboard());
    const result = await useCases.getOwnDashboard(
      { actor: ACTOR, from: '2026-12-11', to: '2026-12-17' },
      SHIPPER,
    );
    expect(result.deliveries?.[0].summary).not.toHaveProperty('orderNo');

    trips.listShipperHistory.mockResolvedValue({
      trips: dashboard().trips,
      total: 1,
    });
    const history = await useCases.listOwnHistory(
      { actor: ACTOR, page: 1, limit: 20 },
      SHIPPER,
    );
    expect(history.trips?.[0].stops?.[0]).not.toHaveProperty('orderNo');
  });

  it('adds orderNo to history stops', async () => {
    const getOrderNumbers = jest.fn().mockResolvedValue(
      new Map([
        [ORDER, 'ORD-1'],
        [ORDER_B, 'ORD-2'],
      ]),
    );
    const { useCases, trips } = setup({ getOrderNumbers });
    trips.listShipperHistory.mockResolvedValue({
      trips: dashboard().trips,
      total: 1,
    });
    const history = await useCases.listOwnHistory(
      { actor: ACTOR, page: 1, limit: 20 },
      SHIPPER,
    );
    expect(history.trips?.[0].stops?.map((s) => s.orderNo)).toEqual([
      'ORD-1',
      'ORD-2',
    ]);
  });

  it('takes the detail orderNo from the order context already read', async () => {
    const orders = {
      getProductionContext: jest.fn().mockResolvedValue({ items: [] }),
      getContext: jest.fn().mockResolvedValue({ orderNumber: 'ORD-9' }),
      getOrderNumbers: jest.fn(),
    };
    const { useCases } = setup(orders);
    const detail = await useCases.getOwnDelivery(
      { actor: ACTOR, deliveryId: DELIVERY },
      SHIPPER,
    );
    expect(detail.delivery.orderNo).toBe('ORD-9');
    expect(orders.getOrderNumbers).not.toHaveBeenCalled();
  });
});

describe('DEL-BE-06 partial routes', () => {
  it('marks the route incomplete when a stop has no point', async () => {
    const { useCases, trips } = setup({});
    trips.getShipperDashboard.mockResolvedValue({
      asOf: '2026-12-11T00:00:00.000Z',
      trips: [
        {
          tripId: 'trip-1',
          date: '2026-12-11',
          status: 'IN_PROGRESS',
          revision: 1,
          stops: [
            { deliveryId: DELIVERY, sequence: 1 },
            { deliveryId: 'no-pin', sequence: 2 },
          ],
        },
      ],
    });
    const dashboard = await useCases.getOwnDashboard(
      { actor: ACTOR, from: '2026-12-11', to: '2026-12-17' },
      SHIPPER,
    );
    expect(dashboard.trips?.[0].routeGeometry).toMatchObject({
      complete: false,
      missingStopCount: 1,
    });
  });
});

describe('DEL-BE-01 handover eligibility on the detail', () => {
  const ready = {
    orderNumber: 'ORD-1',
    status: 'READY_FOR_HANDOVER',
    fulfillmentMode: 'DELIVERY',
    finalConfirmationId: 'fc-1',
    finalPaymentSatisfied: true,
    invoiceIssued: true,
    items: [{ ringItemId: 'ring-a' }],
  };
  const checks = { verify: [], complete: ['QR_VERIFICATION_REQUIRED'] };

  it('adds the order checks to the Operations reasons', async () => {
    const { useCases, trips } = setup({
      getProductionContext: jest.fn().mockResolvedValue({ items: [] }),
      getContext: jest.fn().mockResolvedValue(ready),
    });
    trips.getShipperDelivery.mockResolvedValue({
      ...record,
      handoverChecks: checks,
    });
    const detail = await useCases.getOwnDelivery(
      { actor: ACTOR, deliveryId: DELIVERY },
      SHIPPER,
    );
    expect(detail.delivery.verifyEligibility).toEqual({
      state: 'ALLOWED',
      reasons: [],
    });
    expect(detail.delivery.completeEligibility).toEqual({
      state: 'BLOCKED',
      reasons: ['QR_VERIFICATION_REQUIRED'],
    });
    expect(detail).not.toHaveProperty('handoverChecks');
  });

  it('is UNKNOWN, never ALLOWED, when Commerce cannot be read', async () => {
    const down = () => Promise.reject(new ServiceUnavailableException());
    const { useCases, trips } = setup({
      getProductionContext: jest.fn(down),
      getContext: jest.fn(down),
    });
    trips.getShipperDelivery.mockResolvedValue({
      ...record,
      handoverChecks: checks,
    });
    const detail = await useCases.getOwnDelivery(
      { actor: ACTOR, deliveryId: DELIVERY },
      SHIPPER,
    );
    expect(detail.delivery.verifyEligibility).toEqual({
      state: 'UNKNOWN',
      reasons: ['ORDER_STATUS_UNKNOWN'],
    });
    expect(detail.delivery.completeEligibility).toEqual({
      state: 'BLOCKED',
      reasons: ['QR_VERIFICATION_REQUIRED', 'ORDER_STATUS_UNKNOWN'],
    });
  });

  it('blocks an order that is not paid and invoiced', async () => {
    const { useCases, trips } = setup({
      getProductionContext: jest.fn().mockResolvedValue({ items: [] }),
      getContext: jest
        .fn()
        .mockResolvedValue({ ...ready, invoiceIssued: false }),
    });
    trips.getShipperDelivery.mockResolvedValue({
      ...record,
      handoverChecks: { verify: [], complete: [] },
    });
    const detail = await useCases.getOwnDelivery(
      { actor: ACTOR, deliveryId: DELIVERY },
      SHIPPER,
    );
    expect(detail.delivery.verifyEligibility?.reasons).toEqual([
      'ORDER_NOT_READY',
    ]);
  });
});
