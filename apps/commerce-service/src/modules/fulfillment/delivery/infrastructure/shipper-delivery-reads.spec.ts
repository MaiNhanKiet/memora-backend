import { ConflictException } from '@nestjs/common';
import type { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type { DeliveryFeasibility } from '../../appointments/application/delivery-feasibility.port';
import type { ObjectStoragePort } from '../../../shared/object-storage/object-storage.port';
import type { SystemConfigurationReader } from '../../../shared/system-configurations/system-configuration.reader';
import type { BookingClockRecorder } from '../../shared/booking-clock/infrastructure/booking-clock.recorder';
import type { DeliveryQrSigner } from '../application/delivery-qr-signer';
import { PrismaDeliveryTripRepository } from './prisma-delivery-trip.repository';
import {
  readShipperDelivery,
  readShipperHistory,
} from './shipper-delivery-queries';

const OLD_TRIP = 'c0000000-0000-4000-8000-000000000001';
const TRIP = 'c0000000-0000-4000-8000-000000000002';
const ORDER = '11111111-1111-4111-8111-111111111111';
const DELIVERY = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const PREVIOUS = 'dddddddd-dddd-4ddd-8ddd-000000000001';
const APPOINTMENT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SESSION = '55555555-5555-4555-8555-555555555555';
const SHIPPER = '77777777-7777-4777-8777-777777777777';
const STORE = '99999999-9999-4999-8999-999999999999';
const REQUEST = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const ADDRESS = {
  street: '12 Lê Lợi',
  city: 'Hồ Chí Minh',
  ward: 'Phường Bến Thành',
  district: 'Quận 1',
};

function repository(prisma: unknown) {
  return new PrismaDeliveryTripRepository(
    prisma as LegacyPrismaService,
    {} as DeliveryFeasibility,
    {} as DeliveryQrSigner,
    {} as ObjectStoragePort,
    {} as BookingClockRecorder,
    {} as SystemConfigurationReader,
  );
}

function tripRow(id: string, status: string, date: string) {
  return {
    id,
    trip_date: new Date(date + 'T00:00:00.000Z'),
    shipper_user_id: SHIPPER,
    capacity: 5,
    status,
    revision: 4,
    published_at: new Date('2026-12-08T10:00:00.000Z'),
    started_at: null,
    closed_at: null,
    cancelled_at: null,
    stops: [
      {
        id: 'stop-' + id,
        trip_id: id,
        delivery_id: DELIVERY,
        stop_sequence: 1,
        package_code: 'PKG-1',
        seal_code: 'SEAL-1',
        window_start: null,
        window_end: null,
        removed_at: null,
        created_at: new Date('2026-12-08T09:00:00.000Z'),
        delivery: { order_id: ORDER },
      },
    ],
  };
}

interface ReceiptFilter {
  event_type: string;
  payload_json?: { path: string[]; equals: string };
}
interface CountWhere {
  id: { in: string[] };
  OR: {
    status: string;
    handover_record_id?: { not: null };
    fulfillment_events?: { some: ReceiptFilter };
  }[];
}

describe('D-S7/S8 trip CLOSE checks the Store receipt of the same trip', () => {
  /** The delivery is RETURNED_TO_STORE; its receipt names `receiptTripId`. */
  function closeSetup(receiptTripId: string) {
    const row = tripRow(TRIP, 'IN_PROGRESS', '2026-12-10');
    const delivery = {
      id: DELIVERY,
      status: 'RETURNED_TO_STORE',
      handover_record_id: null,
      events: [{ event_type: 'STORE_RETURN_RECEIVE', tripId: receiptTripId }],
    };
    // Applies the CLOSE count filter to the one delivery, as the database would.
    const count = jest.fn(({ where }: { where: CountWhere }) =>
      Promise.resolve(
        where.id.in.includes(delivery.id) &&
          where.OR.some(
            (rule) =>
              rule.status === delivery.status &&
              (!rule.handover_record_id || delivery.handover_record_id) &&
              (!rule.fulfillment_events ||
                delivery.events.some(
                  (event) =>
                    event.event_type ===
                      rule.fulfillment_events?.some.event_type &&
                    (!rule.fulfillment_events.some.payload_json ||
                      event.tripId ===
                        rule.fulfillment_events.some.payload_json.equals),
                )),
          )
          ? 1
          : 0,
      ),
    );
    const update = jest.fn(() =>
      Promise.resolve({
        ...row,
        status: 'CLOSED',
        revision: row.revision + 1,
      }),
    );
    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      $queryRaw: jest.fn().mockResolvedValue([{ id: TRIP }]),
      delivery_trips: {
        findUniqueOrThrow: jest.fn().mockResolvedValue(row),
        update,
      },
      fulfillment_events: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({}),
      },
      deliveries: { count },
    };
    const prisma = {
      delivery_trips: { findUnique: jest.fn().mockResolvedValue(row) },
      $transaction: jest.fn((run: (client: unknown) => unknown) => run(tx)),
    };
    const close = () =>
      repository(prisma).close({
        tripId: TRIP,
        requestId: REQUEST,
        expectedRevision: 4,
        actorId: STORE,
      });
    return { close, update, count };
  }

  it('a receipt from an earlier trip of the same delivery does not make the new trip closable', async () => {
    const { close, update } = closeSetup(OLD_TRIP);
    await expect(close()).rejects.toThrow(ConflictException);
    expect(update).not.toHaveBeenCalled();
  });

  it('the receipt of this trip lets it close', async () => {
    const { close, update, count } = closeSetup(TRIP);
    await expect(close()).resolves.toMatchObject({ status: 'CLOSED' });
    expect(update).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(count.mock.calls[0][0])).toContain(
      `"payload_json":{"path":["tripId"],"equals":"${TRIP}"}`,
    );
  });
});

describe('Plan C own delivery detail', () => {
  const NOW = new Date('2026-12-10T03:10:00.000Z');

  function detailDb(options: {
    tripStatus: string;
    attemptNo?: number;
    amountDue?: number;
    gate?: { processed_at: Date; payload_json: unknown } | null;
    verifiedAt?: Date;
    events?: unknown[];
  }) {
    const row = {
      id: DELIVERY,
      order_id: ORDER,
      attempt_no: options.attemptNo ?? 2,
      status: 'OUT_FOR_DELIVERY',
      assigned_delivery_staff_id: SHIPPER,
      scheduled_date: new Date('2026-12-10T00:00:00.000Z'),
      delivery_window_start: new Date('1970-01-01T09:00:00.000Z'),
      delivery_window_end: new Date('1970-01-01T12:00:00.000Z'),
      recipient_name: 'Nguyễn Văn A',
      recipient_phone: '0900000000',
      address_snapshot_json: ADDRESS,
      failed_at: null,
      failure_reason: null,
      adjustment_amount: { toNumber: () => options.amountDue ?? 30_000 },
      handover_sessions: {
        id: SESSION,
        handover_type: 'SALE_DELIVERY',
        status: 'VERIFIED',
        expires_at: new Date('2026-12-10T10:00:00.000Z'),
        verified_at: options.verifiedAt ?? new Date('2026-12-10T03:00:00.000Z'),
        verified_via: 'QR',
        verified_by_user_id: SHIPPER,
        appointment_id: APPOINTMENT,
      },
      handover_records: null,
      deliveries: {
        id: PREVIOUS,
        attempt_no: 1,
        status: 'RETURNED_TO_STORE',
        failure_reason: 'CUSTOMER_UNREACHABLE',
      },
      other_deliveries: [],
      delivery_trip_stops: [
        {
          trip_id: TRIP,
          stop_sequence: 2,
          package_code: 'PKG-1',
          seal_code: 'SEAL-1',
          trip: { shipper_user_id: SHIPPER, status: options.tripStatus },
        },
      ],
    };
    const events = [
      // Store receipt of an earlier trip: not this attempt's current receipt.
      {
        id: 'receipt-old',
        event_type: 'STORE_RETURN_RECEIVE',
        dedupe_key: `delivery-custody:${DELIVERY}:r-old`,
        payload_json: { actorId: STORE, tripId: OLD_TRIP },
        created_at: new Date('2026-12-08T12:00:00.000Z'),
        processed_at: null,
      },
      {
        id: 'receipt-now',
        event_type: 'STORE_RETURN_RECEIVE',
        dedupe_key: `delivery-custody:${DELIVERY}:r-now`,
        payload_json: { actorId: STORE, tripId: TRIP },
        created_at: new Date('2026-12-10T12:00:00.000Z'),
        processed_at: null,
      },
      ...(options.events ?? []),
    ];
    return {
      deliveries: { findFirst: jest.fn().mockResolvedValue(row) },
      fulfillment_events: {
        findMany: jest.fn().mockResolvedValue(events),
        findUnique: jest.fn().mockResolvedValue(options.gate ?? null),
      },
      appointments: {
        findUnique: jest.fn().mockResolvedValue({
          id: APPOINTMENT,
          scheduled_date: new Date('2026-12-10T00:00:00.000Z'),
          status: 'SCHEDULED',
          delivery_snapshot_json: { redeliveryId: DELIVERY },
        }),
        findFirst: jest.fn(),
      },
      design_locks: {
        findFirst: jest.fn().mockResolvedValue({
          design_lock_items: [
            { ring_item_id: 'ring-b' },
            { ring_item_id: 'ring-a' },
          ],
        }),
      },
      handover_sessions: {},
    };
  }

  type DetailDb = Parameters<typeof readShipperDelivery>[0];

  it('D-S6/D-S7/D-QR/D-RING: attempt chain, appointment, fee, receipt of this trip, QR window, rings', async () => {
    const db = detailDb({
      tripStatus: 'IN_PROGRESS',
      gate: {
        processed_at: new Date('2026-12-09T00:00:00.000Z'),
        payload_json: { outcome: 'PAID_IN_TIME' },
      },
    });
    const detail = await readShipperDelivery(
      db as unknown as DetailDb,
      DELIVERY,
      SHIPPER,
      NOW,
    );
    expect(detail).toMatchObject({
      previousAttempt: {
        deliveryId: PREVIOUS,
        attemptNo: 1,
        status: 'RETURNED_TO_STORE',
        failureReason: 'CUSTOMER_UNREACHABLE',
      },
      appointment: {
        appointmentId: APPOINTMENT,
        date: '2026-12-10',
        status: 'SCHEDULED',
        window: { date: '2026-12-10', startTime: '09:00', endTime: '12:00' },
      },
      redeliveryFee: 'PAID',
      returnReceipt: {
        receiptId: 'receipt-now',
        receivedAt: '2026-12-10T12:00:00.000Z',
      },
      handoverSession: {
        verificationExpiresAt: '2026-12-10T03:15:00.000Z',
        canComplete: true,
      },
      ringItemIds: ['ring-a', 'ring-b'],
      delivery: {
        piiHidden: false,
        recipient: { name: 'Nguyễn Văn A', phone: '0900000000' },
        area: { ward: 'Phường Bến Thành', district: 'Quận 1' },
      },
    });
    expect(detail?.nextDeliveryId).toBeUndefined();
    expect(db.fulfillment_events.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { dedupe_key: 'DELIVERY_PAYMENT_CUTOFF:' + APPOINTMENT },
      }),
    );
  });

  it('D-S6: an unpaid redelivery fee is UNPAID and the QR cannot complete', async () => {
    const detail = await readShipperDelivery(
      detailDb({ tripStatus: 'IN_PROGRESS' }) as unknown as DetailDb,
      DELIVERY,
      SHIPPER,
      NOW,
    );
    expect(detail?.redeliveryFee).toBe('UNPAID');
    expect(detail?.handoverSession?.canComplete).toBe(false);
  });

  it('D-QR: a scan older than 15 minutes gives canComplete false', async () => {
    const detail = await readShipperDelivery(
      detailDb({
        tripStatus: 'IN_PROGRESS',
        amountDue: 0,
        verifiedAt: new Date('2026-12-10T02:50:00.000Z'),
      }) as unknown as DetailDb,
      DELIVERY,
      SHIPPER,
      NOW,
    );
    expect(detail?.redeliveryFee).toBe('FREE');
    expect(detail?.handoverSession).toMatchObject({
      verificationExpiresAt: '2026-12-10T03:05:00.000Z',
      canComplete: false,
    });
  });

  it('D-PRIV: a CLOSED trip hides recipient and detailed address, keeps the area', async () => {
    const detail = await readShipperDelivery(
      detailDb({ tripStatus: 'CLOSED' }) as unknown as DetailDb,
      DELIVERY,
      SHIPPER,
      NOW,
    );
    expect(detail?.delivery.piiHidden).toBe(true);
    expect(detail?.delivery.recipient).toBeUndefined();
    expect(detail?.delivery.address).toBeUndefined();
    expect(detail?.delivery.area).toEqual({
      city: 'Hồ Chí Minh',
      ward: 'Phường Bến Thành',
      district: 'Quận 1',
    });
    expect(JSON.stringify(detail)).not.toContain('Lê Lợi');
    expect(JSON.stringify(detail)).not.toContain('0900000000');
  });

  it('D-GAP-04: release, receipt and report stay separate; the log keeps this trip only', async () => {
    const custodyEvent = (
      id: string,
      eventType: string,
      at: string,
      payload: Record<string, unknown>,
      processedAt: string | null = at,
    ) => ({
      id,
      event_type: eventType,
      dedupe_key: `delivery-custody:${DELIVERY}:${id}`,
      payload_json: { tripId: TRIP, ...payload },
      created_at: new Date(at),
      processed_at: processedAt ? new Date(processedAt) : null,
    });
    const detail = await readShipperDelivery(
      detailDb({
        tripStatus: 'IN_PROGRESS',
        events: [
          custodyEvent(
            'release-old',
            'STORE_RELEASE',
            '2026-12-08T08:00:00.000Z',
            {
              actorId: STORE,
              tripId: OLD_TRIP,
            },
          ),
          custodyEvent('release', 'STORE_RELEASE', '2026-12-10T01:00:00.000Z', {
            actorId: STORE,
            action: 'STORE_RELEASE',
            packageCode: 'PKG-1',
            sealCode: 'SEAL-1',
            condition: 'INTACT',
          }),
          custodyEvent('scan', 'STAFF_RECEIVE', '2026-12-10T01:30:00.000Z', {
            actorId: SHIPPER,
            action: 'STAFF_RECEIVE',
            packageCode: 'PKG-1',
            sealCode: 'SEAL-1',
            condition: 'INTACT',
          }),
          custodyEvent(
            'report',
            'DISPATCH_EXCEPTION',
            '2026-12-10T02:00:00.000Z',
            {
              actorId: SHIPPER,
              action: 'REPORT_DISPATCH_EXCEPTION',
              issueCode: 'MISSING_PACKAGE',
              packageCode: 'PKG-1',
              sealCode: 'SEAL-1',
              condition: 'DAMAGED',
            },
            null,
          ),
        ],
      }) as unknown as DetailDb,
      DELIVERY,
      SHIPPER,
      NOW,
    );
    const custody = detail?.custody;
    expect(custody).toMatchObject({
      releasedAt: '2026-12-10T01:00:00.000Z',
      scannedAt: '2026-12-10T01:30:00.000Z',
      expected: { packageCode: 'PKG-1', sealCode: 'SEAL-1' },
      received: {
        packageCode: 'PKG-1',
        sealCode: 'SEAL-1',
        condition: 'INTACT',
        at: '2026-12-10T01:30:00.000Z',
      },
      reported: {
        exceptionId: 'report',
        issueCode: 'MISSING_PACKAGE',
        condition: 'DAMAGED',
        status: 'OPEN',
      },
    });
    // G4-4: a missing package has no observed code.
    expect(custody?.reported).not.toHaveProperty('packageCode');
    expect(custody?.reported).not.toHaveProperty('sealCode');
    expect(custody?.events?.map(({ type }) => type)).toEqual([
      'STORE_RETURN_RECEIVE',
      'STORE_RELEASE',
      'STAFF_RECEIVE',
      'DISPATCH_EXCEPTION',
    ]);
    expect(custody?.events?.[3]).toEqual({
      type: 'DISPATCH_EXCEPTION',
      at: '2026-12-10T02:00:00.000Z',
      issueCode: 'MISSING_PACKAGE',
      condition: 'DAMAGED',
      status: 'OPEN',
    });
    expect(JSON.stringify(custody)).not.toContain('release-old');
    // DEL-BE-03: the same milestones in the timeline, with the role that recorded them.
    expect(
      detail?.timeline?.map(({ type, actorRole }) => [type, actorRole]),
    ).toEqual(
      expect.arrayContaining([
        ['STORE_RELEASE', 'STORE'],
        ['STAFF_RECEIVE', 'SHIPPER'],
        ['QR_VERIFIED', 'SHIPPER'],
      ]),
    );
    const times = detail?.timeline?.map(({ at }) => at) ?? [];
    expect([...times].sort()).toEqual(times);
  });
});

describe('DEL-BE-06 delivery points', () => {
  const pin = (latitude: number) => ({ latitude, longitude: 106.7 });
  function pointsDb(
    delivery: Record<string, unknown>,
    appointments: { order_id: string; delivery_snapshot_json: unknown }[],
  ) {
    return {
      deliveries: { findMany: jest.fn().mockResolvedValue([delivery]) },
      appointments: { findMany: jest.fn().mockResolvedValue(appointments) },
    };
  }

  it('uses the newest booking of this attempt and never an older one without a point', async () => {
    const first = {
      id: DELIVERY,
      order_id: ORDER,
      attempt_no: 1,
      address_snapshot_json: pin(10.1),
    };
    const points = await repository(
      pointsDb(first, [
        { order_id: ORDER, delivery_snapshot_json: { address: 'new' } },
        { order_id: ORDER, delivery_snapshot_json: pin(10.2) },
      ]),
    ).findDeliveryPoints([DELIVERY]);
    expect(points.has(DELIVERY)).toBe(false);
  });

  it("ignores another attempt's booking and falls back to the attempt's own address", async () => {
    const redelivery = {
      id: DELIVERY,
      order_id: ORDER,
      attempt_no: 2,
      address_snapshot_json: pin(10.3),
    };
    const points = await repository(
      pointsDb(redelivery, [
        { order_id: ORDER, delivery_snapshot_json: pin(10.9) },
      ]),
    ).findDeliveryPoints([DELIVERY]);
    expect(points.get(DELIVERY)).toEqual(pin(10.3));

    const booked = await repository(
      pointsDb(redelivery, [
        { order_id: ORDER, delivery_snapshot_json: pin(10.9) },
        {
          order_id: ORDER,
          delivery_snapshot_json: { ...pin(10.4), redeliveryId: DELIVERY },
        },
      ]),
    ).findDeliveryPoints([DELIVERY]);
    expect(booked.get(DELIVERY)).toEqual(pin(10.4));
  });
});

describe('D-OPEN / D-S7/S8 shipper dashboard', () => {
  it('lists earlier unfinished trips with overdue and adds the reconciliation', async () => {
    const now = new Date('2026-12-10T02:00:00.000Z');
    const yesterday = tripRow(OLD_TRIP, 'IN_PROGRESS', '2026-12-09');
    const today = {
      ...tripRow(TRIP, 'PUBLISHED', '2026-12-10'),
      stops: [],
    };
    const findTrips = jest.fn().mockResolvedValue([yesterday, today]);
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ now }]),
      delivery_trips: { findMany: findTrips },
      deliveries: {
        findMany: jest.fn(({ where }: { where: Record<string, unknown> }) =>
          Promise.resolve(
            'assigned_delivery_staff_id' in where
              ? []
              : [
                  {
                    id: DELIVERY,
                    order_id: ORDER,
                    attempt_no: 1,
                    status: 'RETURNED_TO_STORE',
                    handover_record_id: null,
                    handover_sessions: null,
                  },
                ],
          ),
        ),
      },
      fulfillment_events: {
        findMany: jest.fn(
          ({ where }: { where: { event_type: { in: string[] } } }) =>
            Promise.resolve(
              where.event_type.in.includes('STORE_RETURN_RECEIVE')
                ? [
                    {
                      id: 'receipt-1',
                      delivery_id: DELIVERY,
                      event_type: 'STORE_RETURN_RECEIVE',
                      payload_json: { tripId: OLD_TRIP },
                      created_at: new Date('2026-12-09T15:00:00.000Z'),
                    },
                  ]
                : [],
            ),
        ),
      },
    };
    const prisma = {
      $transaction: jest.fn((run: (client: unknown) => unknown) => run(tx)),
    };
    const dashboard = await repository(prisma).getShipperDashboard({
      from: new Date('2026-12-10'),
      to: new Date('2026-12-16'),
      shipperId: SHIPPER,
      assignedOnly: false,
    });

    expect(findTrips).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          shipper_user_id: SHIPPER,
          status: { notIn: ['CANCELLED', 'DRAFT'] },
          OR: [
            {
              trip_date: {
                gte: new Date('2026-12-10'),
                lte: new Date('2026-12-16'),
              },
            },
            {
              trip_date: { lt: new Date('2026-12-10') },
              status: { in: ['PUBLISHED', 'IN_PROGRESS'] },
            },
          ],
        },
      }),
    );
    const [old, current] = dashboard.trips ?? [];
    expect(old).toMatchObject({
      tripId: OLD_TRIP,
      overdue: true,
      reconciliation: {
        deliveredCount: 0,
        returnedReceivedCount: 1,
        pendingCount: 0,
        closeReady: true,
      },
    });
    expect(old.stops?.[0]).toMatchObject({
      returnReceipt: {
        receiptId: 'receipt-1',
        receivedAt: '2026-12-09T15:00:00.000Z',
      },
    });
    expect(current).toMatchObject({
      tripId: TRIP,
      overdue: false,
      reconciliation: { pendingCount: 0, closeReady: false },
    });
  });
});

describe('D-R3 shipper history', () => {
  it('lists removed stops, drops draft-time removals and carries no customer contact data', async () => {
    const published = new Date('2026-12-05T10:00:00.000Z');
    const stop = (
      sequence: number,
      deliveryId: string,
      removedAt: Date | null,
    ) => ({
      id: 'stop-' + sequence,
      delivery_id: deliveryId,
      stop_sequence: sequence,
      package_code: 'PKG-' + sequence,
      removed_at: removedAt,
      delivery: {
        order_id: ORDER,
        attempt_no: 1,
        status: 'RETURNED_TO_STORE',
        failure_reason: 'CUSTOMER_UNREACHABLE',
        address_snapshot_json: ADDRESS,
      },
    });
    const trips = [
      {
        id: OLD_TRIP,
        trip_date: new Date('2026-12-06T00:00:00.000Z'),
        status: 'CLOSED',
        published_at: published,
        started_at: null,
        closed_at: new Date('2026-12-06T12:00:00.000Z'),
        cancelled_at: null,
        stops: [
          // Removed while the trip was a draft: never shown to the shipper.
          stop(1, PREVIOUS, new Date('2026-12-05T09:00:00.000Z')),
          // Requeued after the close.
          stop(1, DELIVERY, new Date('2026-12-07T09:00:00.000Z')),
        ],
      },
    ];
    const db = {
      delivery_trips: {
        count: jest.fn().mockResolvedValue(1),
        findMany: jest.fn().mockResolvedValue(trips),
      },
      fulfillment_events: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'receipt-1',
            delivery_id: DELIVERY,
            payload_json: { tripId: OLD_TRIP },
            created_at: new Date('2026-12-06T11:00:00.000Z'),
          },
        ]),
      },
    };
    const result = await readShipperHistory(
      db as unknown as Parameters<typeof readShipperHistory>[0],
      {
        shipperId: SHIPPER,
        from: new Date('2026-11-10'),
        to: new Date('2026-12-10'),
        page: 1,
        limit: 20,
      },
    );
    expect(db.delivery_trips.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          shipper_user_id: SHIPPER,
          trip_date: {
            gte: new Date('2026-11-10'),
            lte: new Date('2026-12-10'),
          },
          OR: [
            { status: { in: ['PUBLISHED', 'IN_PROGRESS', 'CLOSED'] } },
            { status: 'CANCELLED', published_at: { not: null } },
          ],
        },
        skip: 0,
        take: 20,
      }),
    );
    expect(result.total).toBe(1);
    expect(result.trips[0].stops).toEqual([
      {
        deliveryId: DELIVERY,
        orderId: ORDER,
        attemptNo: 1,
        sequence: 1,
        packageCode: 'PKG-1',
        removed: true,
        removedAt: '2026-12-07T09:00:00.000Z',
        status: undefined,
        failureReason: undefined,
        returnReceipt: {
          receiptId: 'receipt-1',
          receivedAt: '2026-12-06T11:00:00.000Z',
        },
        area: {
          city: 'Hồ Chí Minh',
          ward: 'Phường Bến Thành',
          district: 'Quận 1',
        },
      },
    ]);
    expect(JSON.stringify(result)).not.toContain('Lê Lợi');
  });
});
