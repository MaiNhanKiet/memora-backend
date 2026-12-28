import { ConflictException } from '@nestjs/common';
import { DELIVERY_UNSCHEDULE_ERRORS } from '@app/contracts';
import type { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type { BookingClockRecorder } from '../../shared/booking-clock/infrastructure/booking-clock.recorder';
import { PrismaDeliveryUnscheduleRepository } from './prisma-delivery-unschedule.repository';
import { PrismaDeliveryRepository } from './prisma-delivery.repository';

const ORDER = '11111111-1111-4111-8111-111111111111';
const BOOKING_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const BOOKING_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const DELIVERY = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const TRIP = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const REQUEST = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const MANAGER = '99999999-9999-4999-8999-999999999999';

/** Transaction stand-in for the unschedule: the current booking is B on a DRAFT trip. */
function unscheduleTx(saved?: { payload_json: unknown; created_at: Date }) {
  return {
    $executeRaw: jest.fn().mockResolvedValue(1),
    $queryRaw: jest.fn().mockResolvedValue([{ status: 'DRAFT' }]),
    fulfillment_events: {
      findUnique: jest.fn().mockResolvedValue(saved ?? null),
      findFirst: jest.fn().mockResolvedValue(null),
      createMany: jest.fn().mockResolvedValue({ count: 2 }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    appointments: {
      findFirst: jest.fn().mockResolvedValue({
        id: BOOKING_B,
        scheduled_date: new Date('2026-12-15T00:00:00.000Z'),
      }),
      update: jest.fn().mockResolvedValue({}),
    },
    deliveries: {
      findFirst: jest.fn().mockResolvedValue({
        id: DELIVERY,
        status: 'ASSIGNED',
        handover_session_id: null,
      }),
      update: jest.fn().mockResolvedValue({}),
    },
    delivery_trip_stops: {
      findFirst: jest.fn().mockResolvedValue({ id: 'stop-1', trip_id: TRIP }),
      update: jest.fn().mockResolvedValue({}),
    },
    delivery_trips: { update: jest.fn().mockResolvedValue({}) },
    handover_sessions: {
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
  };
}

function unscheduleRepository(tx: ReturnType<typeof unscheduleTx>) {
  const prisma = {
    $transaction: jest.fn((run: (client: unknown) => unknown) => run(tx)),
  } as unknown as LegacyPrismaService;
  const clock = {
    record: jest.fn().mockResolvedValue(undefined),
  } as unknown as BookingClockRecorder;
  return new PrismaDeliveryUnscheduleRepository(prisma, clock);
}

const command = {
  orderId: ORDER,
  requestId: REQUEST,
  reason: 'Xe hỏng',
  actorId: MANAGER,
};

describe('05 delivery unschedule with expectedAppointmentId', () => {
  it('409 APPOINTMENT_CHANGED:<current> when the Manager saw another booking; B stays', async () => {
    const tx = unscheduleTx();
    await expect(
      unscheduleRepository(tx).unschedule({
        ...command,
        expectedAppointmentId: BOOKING_A,
      }),
    ).rejects.toThrow(
      new ConflictException(`APPOINTMENT_CHANGED:${BOOKING_B}`),
    );
    expect(tx.appointments.update).not.toHaveBeenCalled();
    expect(tx.delivery_trip_stops.update).not.toHaveBeenCalled();
    expect(tx.fulfillment_events.createMany).not.toHaveBeenCalled();
  });

  it('removes the booking it names and stores the guard for the replay', async () => {
    const tx = unscheduleTx();
    const result = await unscheduleRepository(tx).unschedule({
      ...command,
      expectedAppointmentId: BOOKING_B,
    });
    expect(result).toMatchObject({
      appointmentId: BOOKING_B,
      appointmentStatus: 'CANCELLED_BY_STORE',
      deliveryId: DELIVERY,
      tripId: TRIP,
    });
    expect(tx.appointments.update).toHaveBeenCalledWith({
      where: { id: BOOKING_B },
      data: { status: 'CANCELLED_BY_STORE' },
    });
    const [{ data }] = tx.fulfillment_events.createMany.mock.calls[0] as [
      { data: { payload_json: Record<string, unknown> }[] },
    ];
    expect(data[0].payload_json.expectedAppointmentId).toBe(BOOKING_B);
  });

  it('replays the same request and rejects the same requestId with another guard', async () => {
    const saved = {
      created_at: new Date('2026-12-10T03:00:00.000Z'),
      payload_json: {
        ...command,
        appointmentId: BOOKING_B,
        expectedAppointmentId: BOOKING_B,
        scheduledDate: '2026-12-15',
        deliveryId: DELIVERY,
        tripId: TRIP,
      },
    };
    const replay = await unscheduleRepository(unscheduleTx(saved)).unschedule({
      ...command,
      expectedAppointmentId: BOOKING_B,
    });
    expect(replay).toMatchObject({
      appointmentId: BOOKING_B,
      unscheduledAt: '2026-12-10T03:00:00.000Z',
    });
    await expect(
      unscheduleRepository(unscheduleTx(saved)).unschedule({
        ...command,
        expectedAppointmentId: BOOKING_A,
      }),
    ).rejects.toThrow(DELIVERY_UNSCHEDULE_ERRORS.REQUEST_CONFLICT);
    // A request saved before the guard existed replays only without a guard.
    const legacy = {
      ...saved,
      payload_json: { ...saved.payload_json, expectedAppointmentId: undefined },
    };
    await expect(
      unscheduleRepository(unscheduleTx(legacy)).unschedule(command),
    ).resolves.toMatchObject({ appointmentId: BOOKING_B });
  });
});

describe('05 / 06 deliveries list', () => {
  function listRepository(
    rows: Record<string, unknown>[],
    scheduled: { id: string; order_id: string }[],
  ) {
    const prisma = {
      $transaction: jest.fn((calls: Promise<unknown>[]) => Promise.all(calls)),
      deliveries: {
        findMany: jest.fn().mockResolvedValue(rows),
        count: jest.fn().mockResolvedValue(rows.length),
      },
      fulfillment_events: { findMany: jest.fn().mockResolvedValue([]) },
      appointments: { findMany: jest.fn().mockResolvedValue(scheduled) },
    } as unknown as LegacyPrismaService;
    return new PrismaDeliveryRepository(prisma);
  }
  const row = (overrides: Record<string, unknown>) => ({
    id: DELIVERY,
    order_id: ORDER,
    attempt_no: 1,
    status: 'DELIVERY_FAILED',
    assigned_delivery_staff_id: null,
    scheduled_date: null,
    delivery_window_start: null,
    delivery_window_end: null,
    failed_at: new Date('2026-12-09T05:00:00.000Z'),
    failure_reason: 'SYSTEM_UNAVAILABLE',
    attempt_counted: true,
    fault_confirmed_at: null,
    ...overrides,
  });

  it('flags a MEMORA-fault failure the Manager has not reviewed yet', async () => {
    const { deliveries } = await listRepository([row({})], []).list({
      page: 1,
      limit: 20,
    });
    expect(deliveries[0]).toMatchObject({
      failureReason: 'SYSTEM_UNAVAILABLE',
      attemptCounted: true,
      faultReviewed: false,
      requiresMemoraFaultConfirmation: true,
    });
    expect(deliveries[0].appointmentId).toBeUndefined();
  });

  it('a confirmed MEMORA fault no longer needs review and does not count', async () => {
    const { deliveries } = await listRepository(
      [
        row({
          status: 'RETURNED_TO_STORE',
          attempt_counted: false,
          fault_confirmed_at: new Date('2026-12-09T09:00:00.000Z'),
        }),
      ],
      [],
    ).list({ page: 1, limit: 20 });
    expect(deliveries[0]).toMatchObject({
      attemptCounted: false,
      faultReviewed: true,
      requiresMemoraFaultConfirmation: false,
    });
  });

  it('a customer-fault failure never asks for the MEMORA-fault confirmation', async () => {
    const { deliveries } = await listRepository(
      [row({ failure_reason: 'CUSTOMER_UNREACHABLE' })],
      [],
    ).list({ page: 1, limit: 20 });
    expect(deliveries[0]).toMatchObject({
      failureReason: 'CUSTOMER_UNREACHABLE',
      attemptCounted: true,
      requiresMemoraFaultConfirmation: false,
    });
  });

  it("returns the order's current SCHEDULED booking as appointmentId", async () => {
    const { deliveries } = await listRepository(
      [
        row({
          status: 'ASSIGNED',
          failed_at: null,
          failure_reason: null,
        }),
      ],
      [{ id: BOOKING_B, order_id: ORDER }],
    ).list({ page: 1, limit: 20 });
    expect(deliveries[0]).toMatchObject({
      appointmentId: BOOKING_B,
      requiresMemoraFaultConfirmation: false,
    });
    expect(deliveries[0].failureReason).toBeUndefined();
  });
});
