import { ConflictException } from '@nestjs/common';
import type { PrismaService } from '../../../../persistence/prisma/prisma.service';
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
    prisma as unknown as PrismaService,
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
