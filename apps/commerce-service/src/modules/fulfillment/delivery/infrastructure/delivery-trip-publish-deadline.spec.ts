import { ConflictException } from '@nestjs/common';
import type { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type { DeliveryFeasibility } from '../../appointments/application/delivery-feasibility.port';
import type { ObjectStoragePort } from '../../../shared/object-storage/object-storage.port';
import type { SystemConfigurationReader } from '../../../shared/system-configurations/system-configuration.reader';
import type { BookingClockRecorder } from '../../shared/booking-clock/infrastructure/booking-clock.recorder';
import {
  isWindowResponseOpen,
  windowResponseDeadline,
} from '../../shared/delivery-window/delivery-window-deadline';
import type { DeliveryQrSigner } from '../application/delivery-qr-signer';
import type { DeliveryTripRepository } from '../application/delivery-trip.repository';
import { DeliveryTripUseCases } from '../application/delivery-trip.use-cases';
import { PrismaDeliveryTripRepository } from './prisma-delivery-trip.repository';

const TRIP = 'c0000000-0000-4000-8000-000000000002';
const ORDER = '11111111-1111-4111-8111-111111111111';
const DELIVERY = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const REQUEST = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const MANAGER = '99999999-9999-4999-8999-999999999999';
// Trip on 2026-12-15: customers answer the D-1 window until 20:00 on 2026-12-14 (13:00 UTC).
const DEADLINE = '2026-12-14T13:00:00.000Z';

function tripRow(status: string, revision: number, date = '2026-12-15') {
  return {
    id: TRIP,
    trip_date: new Date(date + 'T00:00:00.000Z'),
    shipper_user_id: MANAGER,
    capacity: 5,
    status,
    revision,
    published_at: status === 'PUBLISHED' ? new Date(DEADLINE) : null,
    started_at: null,
    closed_at: null,
    stops: [
      {
        id: 'stop-1',
        delivery_id: DELIVERY,
        stop_sequence: 1,
        package_code: null,
        seal_code: null,
        window_start: null,
        window_end: null,
        delivery: { order_id: ORDER },
      },
    ],
  };
}

function setup(
  row: ReturnType<typeof tripRow>,
  previous: { id: string } | null = null,
) {
  const tables = {
    $executeRaw: jest.fn().mockResolvedValue(1),
    $queryRaw: jest.fn().mockResolvedValue([{ id: TRIP }]),
    delivery_trips: {
      findUnique: jest.fn().mockResolvedValue(row),
      findUniqueOrThrow: jest.fn().mockResolvedValue(row),
      update: jest.fn(() =>
        Promise.resolve({
          ...row,
          status: 'PUBLISHED',
          revision: row.revision + 1,
        }),
      ),
    },
    fulfillment_events: {
      findUnique: jest.fn().mockResolvedValue(previous),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({}),
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const prisma = {
    ...tables,
    $transaction: jest.fn((run: (client: unknown) => unknown) => run(tables)),
  };
  const repository = new PrismaDeliveryTripRepository(
    prisma as unknown as LegacyPrismaService,
    {
      canFollow: jest.fn().mockResolvedValue(true),
    } as unknown as DeliveryFeasibility,
    {} as DeliveryQrSigner,
    {} as ObjectStoragePort,
    {} as BookingClockRecorder,
    {} as SystemConfigurationReader,
  );
  // The manifest content is not under test: no stop needs a QR session here.
  jest
    .spyOn(
      repository as unknown as { readPublicationStops: () => Promise<[]> },
      'readPublicationStops',
    )
    .mockResolvedValue([]);
  const publish = () =>
    repository.publish({
      tripId: TRIP,
      requestId: REQUEST,
      expectedRevision: 3,
      actorId: MANAGER,
      verifiedOrders: new Map(),
    });
  return { prisma, publish };
}

describe('04b trip publication waits for the D-1 answer deadline', () => {
  afterEach(() => jest.useRealTimers());

  it('uses the same deadline as WINDOW_RESPONSE_CLOSED', () => {
    expect(windowResponseDeadline('2026-12-15').toISOString()).toBe(DEADLINE);
    expect(
      isWindowResponseOpen('2026-12-15', new Date('2026-12-14T12:59:59.999Z')),
    ).toBe(true);
    expect(isWindowResponseOpen('2026-12-15', new Date(DEADLINE))).toBe(false);
  });

  it('before the deadline: 409 with the deadline, nothing published', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-14T12:59:59.000Z') });
    const { prisma, publish } = setup(tripRow('DRAFT', 3));
    await expect(publish()).rejects.toThrow(
      new ConflictException(
        `TRIP_PUBLISH_BEFORE_RESPONSE_DEADLINE:${DEADLINE}`,
      ),
    );
    expect(prisma.delivery_trips.update).not.toHaveBeenCalled();
    expect(prisma.fulfillment_events.create).not.toHaveBeenCalled();
  });

  it('at the deadline: publishes', async () => {
    jest.useFakeTimers({ now: new Date(DEADLINE) });
    const { prisma, publish } = setup(tripRow('DRAFT', 3));
    await expect(publish()).resolves.toMatchObject({
      status: 'PUBLISHED',
      revision: 4,
    });
    expect(prisma.delivery_trips.update).toHaveBeenCalledTimes(1);
  });

  it('a trip for today (deadline already past) publishes as before', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-14T02:00:00.000Z') });
    const { prisma, publish } = setup(tripRow('DRAFT', 3, '2026-12-14'));
    await expect(publish()).resolves.toMatchObject({ status: 'PUBLISHED' });
    expect(prisma.delivery_trips.update).toHaveBeenCalledTimes(1);
  });

  it('the use case fails fast before calling Commerce or the repository', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-14T12:00:00.000Z') });
    const trips = {
      getPublicationContext: jest.fn().mockResolvedValue({
        trip: {
          tripId: TRIP,
          date: '2026-12-15',
          status: 'DRAFT',
          revision: 3,
        },
        orderIds: [ORDER],
      }),
      publish: jest.fn(),
    };
    const orders = { getContext: jest.fn() };
    const useCases = new DeliveryTripUseCases(
      trips as unknown as DeliveryTripRepository,
      { requireEligible: jest.fn() },
      orders as never,
      {} as never,
      {} as never,
      {} as never,
    );
    await expect(
      useCases.publish(
        {
          actor: { userId: MANAGER },
          tripId: TRIP,
          requestId: REQUEST,
          expectedRevision: 3,
        },
        MANAGER,
      ),
    ).rejects.toThrow(`TRIP_PUBLISH_BEFORE_RESPONSE_DEADLINE:${DEADLINE}`);
    expect(orders.getContext).not.toHaveBeenCalled();
    expect(trips.publish).not.toHaveBeenCalled();
  });

  it('the idempotent replay of a published trip is unaffected', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-14T10:00:00.000Z') });
    const { prisma, publish } = setup(tripRow('PUBLISHED', 4), {
      id: 'published-event',
    });
    await expect(publish()).resolves.toMatchObject({
      status: 'PUBLISHED',
      revision: 4,
    });
    expect(prisma.delivery_trips.update).not.toHaveBeenCalled();
  });
});

// Manual stops on a draft (2026-12-11): a manual manifest may add a package from the planning pool
// (same eligibility as automatic planning) and a package taken off goes back to the pool.
describe('manual manifest of a draft trip', () => {
  const ADDED = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const OTHER_ORDER = '22222222-2222-4222-8222-222222222222';

  function manual(stops: string[]) {
    const { prisma } = setup(tripRow('DRAFT', 3));
    const tables = prisma as unknown as Record<
      string,
      Record<string, jest.Mock>
    > & {
      $executeRaw: jest.Mock;
      $transaction: jest.Mock;
    };
    // The transaction client is the same object, so the tables added below are seen inside it.
    tables.$transaction = jest.fn((work: (client: unknown) => unknown) =>
      work(tables),
    );
    const assignedRows = stops.map((id) => ({
      id,
      order_id: id === DELIVERY ? ORDER : OTHER_ORDER,
      delivery_window_start: null,
      delivery_window_end: null,
    }));
    tables.deliveries = {
      findMany: jest
        .fn()
        // per-order locks, then the assigned deliveries check
        .mockResolvedValueOnce(
          assignedRows.map(({ order_id }) => ({ order_id })),
        )
        .mockResolvedValueOnce(assignedRows),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findUniqueOrThrow: jest.fn().mockResolvedValue({ order_id: ORDER }),
    };
    tables.delivery_trip_stops = {
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      createMany: jest.fn().mockResolvedValue({ count: stops.length }),
    };
    const repository = new PrismaDeliveryTripRepository(
      prisma as unknown as LegacyPrismaService,
      {} as DeliveryFeasibility,
      {} as DeliveryQrSigner,
      {} as ObjectStoragePort,
      {} as BookingClockRecorder,
      {} as SystemConfigurationReader,
    );
    const run = () =>
      repository.setManifest({
        tripId: TRIP,
        requestId: REQUEST,
        expectedRevision: 3,
        actorId: MANAGER,
        automatic: false,
        stops: stops.map((deliveryId, index) => ({
          deliveryId,
          packageCode: `PKG-${index}`,
          sealCode: `SEAL-${index}`,
        })),
      });
    return { tables, run };
  }

  it('assigns only the added package and keeps the existing stop', async () => {
    const { tables, run } = manual([ADDED, DELIVERY]);
    await run();
    // One raw UPDATE assigns from the pool, after the per-order advisory locks.
    const assignCalls = tables.$executeRaw.mock.calls.filter(
      (call: unknown[]) =>
        String((call[0] as TemplateStringsArray).join('?')).includes(
          "SET status = 'ASSIGNED'",
        ),
    );
    expect(assignCalls).toHaveLength(1);
    expect(assignCalls[0]).toContainEqual([ADDED]);
    expect(tables.deliveries.updateMany).not.toHaveBeenCalled();
    const createCalls = tables.delivery_trip_stops.createMany.mock
      .calls as unknown[][];
    const created = createCalls[0][0] as {
      data: { delivery_id: string; stop_sequence: number }[];
    };
    expect(
      created.data.map((row) => [row.delivery_id, row.stop_sequence]),
    ).toEqual([
      [ADDED, 1],
      [DELIVERY, 2],
    ]);
  });

  it('releases a package taken off the draft back to the planning pool', async () => {
    const { tables, run } = manual([]);
    await run();
    const release: unknown = expect.objectContaining({
      where: expect.objectContaining({
        id: { in: [DELIVERY] },
        status: 'ASSIGNED',
        accepted_at: null,
      }) as unknown,
      data: expect.objectContaining({
        status: 'CREATED',
        assigned_delivery_staff_id: null,
      }) as unknown,
    });
    expect(tables.deliveries.updateMany).toHaveBeenCalledWith(release);
  });
});

// Change the courier of a trip (2026-12-11).
describe('reassign the courier of a trip', () => {
  const NEW_SHIPPER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

  function reassign(
    status: string,
    deliveryStatus = 'ASSIGNED',
    busy: { id: string } | null = null,
  ) {
    const row = tripRow(status, 3);
    const { prisma } = setup(row);
    const tables = prisma as unknown as Record<
      string,
      Record<string, jest.Mock>
    > & { $transaction: jest.Mock };
    tables.$transaction = jest.fn((work: (client: unknown) => unknown) =>
      work(tables),
    );
    tables.delivery_trips.findFirst = jest.fn().mockResolvedValue(busy);
    tables.delivery_trips.update = jest.fn(() =>
      Promise.resolve({ ...row, shipper_user_id: NEW_SHIPPER, revision: 4 }),
    );
    tables.fulfillment_events.findFirst = jest.fn().mockResolvedValue(null);
    tables.fulfillment_events.updateMany = jest
      .fn()
      .mockResolvedValue({ count: 1 });
    tables.deliveries = {
      findMany: jest
        .fn()
        .mockResolvedValue([
          { id: DELIVERY, order_id: ORDER, status: deliveryStatus },
        ]),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    };
    const repository = new PrismaDeliveryTripRepository(
      prisma as unknown as LegacyPrismaService,
      {} as DeliveryFeasibility,
      {} as DeliveryQrSigner,
      {} as ObjectStoragePort,
      {} as BookingClockRecorder,
      {} as SystemConfigurationReader,
    );
    jest.spyOn(repository, 'getPublicationContext').mockResolvedValue({
      trip: { revision: 3 },
      orderIds: [ORDER],
    } as never);
    const run = () =>
      repository.reassignShipper({
        tripId: TRIP,
        requestId: REQUEST,
        expectedRevision: 3,
        actorId: MANAGER,
        shipperId: NEW_SHIPPER,
      });
    return { tables, run };
  }

  it('moves a published trip and its packages, and tells both couriers', async () => {
    const { tables, run } = reassign('PUBLISHED');
    await expect(run()).resolves.toMatchObject({ revision: 4 });
    const moved: unknown = expect.objectContaining({
      where: expect.objectContaining({
        status: 'ASSIGNED',
        assigned_delivery_staff_id: MANAGER,
      }) as unknown,
      data: expect.objectContaining({
        assigned_delivery_staff_id: NEW_SHIPPER,
      }) as unknown,
    });
    expect(tables.deliveries.updateMany).toHaveBeenCalledWith(moved);
    const calls = tables.fulfillment_events.createMany.mock
      .calls as unknown[][];
    const events = (
      calls[0][0] as {
        data: { event_type: string; payload_json: { shipperUserId: string } }[];
      }
    ).data;
    expect(
      events.map((e) => [e.event_type, e.payload_json.shipperUserId]),
    ).toEqual([
      ['SHIPPER_TRIP_REASSIGNED', MANAGER],
      ['SHIPPER_TRIP_PUBLISHED', NEW_SHIPPER],
    ]);
  });

  it('a draft changes courier without notices', async () => {
    const { tables, run } = reassign('DRAFT');
    await run();
    expect(tables.fulfillment_events.createMany).not.toHaveBeenCalled();
    expect(tables.fulfillment_events.create).toHaveBeenCalledTimes(1);
  });

  it('refuses a busy courier or a package that left the Store', async () => {
    await expect(
      reassign('PUBLISHED', 'ASSIGNED', { id: 'other-trip' }).run(),
    ).rejects.toThrow('already has a trip on this date');
    await expect(
      reassign('PUBLISHED', 'READY_FOR_PICKUP').run(),
    ).rejects.toThrow('already left the Store');
  });
});

// Manager planning map (2026-12-11): ListDeliveryTrips with includeMap.
describe('Manager trip list with the planning map', () => {
  const STORE = { name: 'MEMORA', latitude: 10.77, longitude: 106.7 };
  const POINT = { latitude: 10.78, longitude: 106.71 };
  function setupList() {
    const trips = {
      list: jest.fn().mockResolvedValue([
        {
          tripId: TRIP,
          date: '2026-12-20',
          status: 'PUBLISHED',
          revision: 2,
          stops: [{ deliveryId: DELIVERY, sequence: 1 }],
        },
      ]),
      findDeliveryPoints: jest
        .fn()
        .mockResolvedValue(new Map([[DELIVERY, POINT]])),
    };
    const routes = {
      store: jest.fn().mockReturnValue(STORE),
      route: jest.fn().mockResolvedValue({ coordinates: [[106.7, 10.77]] }),
    };
    const useCases = new DeliveryTripUseCases(
      trips as unknown as DeliveryTripRepository,
      { requireEligible: jest.fn() },
      {} as never,
      routes as never,
      {} as never,
      {} as never,
    );
    return { useCases, trips, routes };
  }
  const request = (to: string, includeMap?: boolean) => ({
    actor: { userId: MANAGER },
    from: '2026-12-15',
    to,
    ...(includeMap === undefined ? {} : { includeMap }),
  });

  it('adds stop locations, the route and the Store only when asked', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-11T03:00:00.000Z') });
    const { useCases, routes } = setupList();
    const plain = await useCases.list(request('2026-12-21'));
    expect(plain).not.toHaveProperty('store');
    expect(routes.route).not.toHaveBeenCalled();
    const mapped = await useCases.list(request('2026-12-21', true));
    expect(mapped.store).toEqual(STORE);
    expect(mapped.trips?.[0]).toMatchObject({
      stops: [{ deliveryId: DELIVERY, location: POINT }],
      routeGeometry: { complete: true, missingStopCount: 0 },
    });
    jest.useRealTimers();
  });

  it('maps a recent CLOSED trip only for the Manager flag, never a CANCELLED one', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-11T03:00:00.000Z') });
    const { useCases, trips } = setupList();
    const closed = (status: string, date: string) => ({
      tripId: TRIP,
      date,
      status,
      revision: 5,
      stops: [{ deliveryId: DELIVERY, sequence: 1 }],
    });
    trips.list.mockResolvedValue([
      closed('CLOSED', '2026-12-10'),
      closed('CANCELLED', '2026-12-10'),
      closed('CLOSED', '2026-11-01'),
    ]);
    const without = await useCases.list(request('2026-12-16', true));
    expect(without.trips?.[0]).not.toHaveProperty('routeGeometry');
    const withClosed = await useCases.list({
      ...request('2026-12-16', true),
      includeClosedMap: true,
    });
    expect(withClosed.trips?.[0]).toHaveProperty('routeGeometry');
    expect(withClosed.trips?.[1]).not.toHaveProperty('routeGeometry');
    expect(withClosed.trips?.[2]).not.toHaveProperty('routeGeometry');
    jest.useRealTimers();
  });

  it('refuses the map for more than 7 days', async () => {
    const { useCases, trips } = setupList();
    await expect(useCases.list(request('2026-12-22', true))).rejects.toThrow(
      'Invalid delivery trip date range',
    );
    expect(trips.list).not.toHaveBeenCalled();
  });
});
