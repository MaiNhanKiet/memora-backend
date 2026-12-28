import { BadRequestException, ConflictException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import {
  DELIVERY_DECLINE_LIMIT_REACHED,
  type EnqueueNotificationRequest,
  type GetPickupOrderContextResponse,
} from '@app/contracts';
import type { LegacyPrismaService } from '../../../persistence/legacy-prisma/legacy-prisma.service';
import type { BookingClockRecorder } from '../shared/booking-clock/infrastructure/booking-clock.recorder';
import type { SystemConfigurationReader } from '../../shared/system-configurations/system-configuration.reader';
import type { DeliveryFeasibility } from './application/delivery-feasibility.port';
import type { DeliveryAppointmentRepository } from './application/delivery-appointment.repository';
import { DeliveryAppointmentUseCases } from './application/delivery-appointment.use-cases';
import type { PickupNotificationRepository } from './application/pickup-notification.repository';
import type { PickupNotificationDelivery } from './application/pickup-notification-delivery.port';
import type { PickupCalendar } from './application/pickup-calendar';
import { ProcessPickupNotificationUseCase } from './application/process-pickup-notification.use-case';
import type { OrderMilestones } from '../../shared/order-milestones/order-milestones.port';
import type { FinalQcUseCases } from '../../production/final-qc/application/final-qc.use-cases';
import {
  PrismaDeliveryAppointmentRepository,
  findCurrentWindowNotice,
} from './infrastructure/prisma-delivery-appointment.repository';
import { PrismaDeliveryHandoverRepository } from '../delivery/infrastructure/prisma-delivery-handover.repository';

const ORDER = '11111111-1111-4111-8111-111111111111';
const OWNER = '22222222-2222-4222-8222-222222222222';
const BOOKING = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const DELIVERY = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const TRIP_NEW = 'c0000000-0000-4000-8000-000000000002';
const STOP_OLD = '50000000-0000-4000-8000-000000000001';
const STOP_NEW = '50000000-0000-4000-8000-000000000002';
const NOTICE_OLD = '70000000-0000-4000-8000-000000000001';
const NOTICE_NEW = '70000000-0000-4000-8000-000000000002';
const REQUEST = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
// D-1 of 2026-12-15 before 20:00 Ho Chi Minh City.
const NOW = new Date('2026-12-14T05:00:00.000Z');

const notice = (
  id: string,
  stopId: string,
  payload: Record<string, unknown>,
) => ({
  id,
  payload_json: { stopId, timeWindow: '09:00–12:00', ...payload },
});

interface TxOptions {
  notices?: ReturnType<typeof notice>[];
  liveStops?: string[];
  tripStatus?: string;
  declines?: number;
  saved?: { payload_json: unknown; created_at: Date };
}

/** Transaction stand-in: booking on a trip stop, the D-1 notices and the decline count. */
function windowTx(options: TxOptions = {}) {
  const {
    notices = [notice(NOTICE_NEW, STOP_NEW, { sentAt: NOW.toISOString() })],
    liveStops = [STOP_NEW],
    tripStatus = 'DRAFT',
    declines = 0,
  } = options;
  return {
    $executeRaw: jest.fn().mockResolvedValue(1),
    $queryRaw: jest.fn().mockResolvedValue([{ status: tripStatus }]),
    fulfillment_events: {
      findUnique: jest.fn().mockResolvedValue(options.saved ?? null),
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue(notices),
      count: jest.fn().mockResolvedValue(declines),
      create: jest.fn().mockResolvedValue({}),
      createMany: jest.fn().mockResolvedValue({ count: 2 }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    delivery_trip_stops: {
      findMany: jest.fn(({ where }: { where: { id: { in: string[] } } }) =>
        Promise.resolve(
          where.id.in
            .filter((id) => liveStops.includes(id))
            .map((id) => ({ id })),
        ),
      ),
      findFirst: jest
        .fn()
        .mockResolvedValue({ id: STOP_NEW, trip_id: TRIP_NEW }),
      update: jest.fn().mockResolvedValue({}),
    },
    delivery_trips: { update: jest.fn().mockResolvedValue({}) },
    appointments: {
      findFirst: jest.fn().mockResolvedValue({
        id: BOOKING,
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
      create: jest.fn(),
    },
    handover_sessions: {
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
  };
}
type WindowTx = ReturnType<typeof windowTx>;

function appointmentRepository(tx: WindowTx) {
  const prisma = {
    ...tx,
    $transaction: jest.fn((run: (client: unknown) => unknown) => run(tx)),
  } as unknown as LegacyPrismaService;
  const clock = { record: jest.fn().mockResolvedValue(undefined) };
  const repository = new PrismaDeliveryAppointmentRepository(
    prisma,
    {} as DeliveryFeasibility,
    clock as unknown as BookingClockRecorder,
  );
  return { repository, clock };
}

const answer = (overrides: Record<string, unknown> = {}) => ({
  orderId: ORDER,
  requestId: REQUEST,
  customerIdentityId: OWNER,
  expectedNoticeId: NOTICE_NEW,
  response: 'NOT_AVAILABLE' as const,
  now: NOW,
  ...overrides,
});

function createdEvents(tx: WindowTx) {
  return [
    ...tx.fulfillment_events.create.mock.calls.map(
      ([arg]) => (arg as { data: Record<string, unknown> }).data,
    ),
    ...tx.fulfillment_events.createMany.mock.calls.flatMap(
      ([arg]) => (arg as { data: Record<string, unknown>[] }).data,
    ),
  ];
}

describe('04 current D-1 window notice', () => {
  it('is the newest sent notice whose trip stop is still live (a re-planned trip replaces it)', async () => {
    const tx = windowTx({
      notices: [
        notice(NOTICE_NEW, STOP_NEW, { sentAt: NOW.toISOString() }),
        notice(NOTICE_OLD, STOP_OLD, { sentAt: NOW.toISOString() }),
      ],
      liveStops: [STOP_NEW],
    });
    await expect(
      findCurrentWindowNotice(tx as never, BOOKING),
    ).resolves.toEqual({ id: NOTICE_NEW, timeWindow: '09:00–12:00' });
  });

  it('keeps the same id while a failed email is retried (same event, noticeAttempt bumped)', async () => {
    const tx = windowTx({
      notices: [notice(NOTICE_NEW, STOP_NEW, { noticeAttempt: 1 })],
    });
    await expect(
      findCurrentWindowNotice(tx as never, BOOKING),
    ).resolves.toMatchObject({ id: NOTICE_NEW });
  });

  it('is none before the first send and once the stop left its trip', async () => {
    await expect(
      findCurrentWindowNotice(
        windowTx({ notices: [notice(NOTICE_NEW, STOP_NEW, {})] }) as never,
        BOOKING,
      ),
    ).resolves.toBeUndefined();
    await expect(
      findCurrentWindowNotice(windowTx({ liveStops: [] }) as never, BOOKING),
    ).resolves.toBeUndefined();
  });

  it('GET delivery appointment returns windowNoticeId with the time window', async () => {
    const tx = windowTx();
    tx.appointments.findFirst.mockResolvedValue({
      id: BOOKING,
      order_id: ORDER,
      mode: 'DELIVERY',
      status: 'SCHEDULED',
      scheduled_date: new Date('2026-12-15T00:00:00.000Z'),
      payment_deadline_at: new Date('2026-12-14T08:00:00.000Z'),
      delivery_snapshot_json: { latitude: 10.77, longitude: 106.7 },
    });
    tx.deliveries.findFirst.mockResolvedValue(null);
    tx.fulfillment_events.findFirst.mockResolvedValue({
      payload_json: { timeWindow: '09:00–12:00' },
    });
    const { repository } = appointmentRepository(tx);
    const { appointment } = await repository.orderSchedule(ORDER);
    expect(appointment).toMatchObject({
      appointmentId: BOOKING,
      timeWindow: '09:00–12:00',
      windowNoticeId: NOTICE_NEW,
    });
  });
});

describe('04 window response names its notice', () => {
  it('409 WINDOW_NOTICE_CHANGED:<current> for an old notice; nothing is written', async () => {
    const tx = windowTx();
    const { repository } = appointmentRepository(tx);
    await expect(
      repository.recordWindowResponse(answer({ expectedNoticeId: NOTICE_OLD })),
    ).rejects.toThrow(
      new ConflictException(`WINDOW_NOTICE_CHANGED:${NOTICE_NEW}`),
    );
    expect(tx.fulfillment_events.create).not.toHaveBeenCalled();
    expect(tx.appointments.update).not.toHaveBeenCalled();
  });

  it('409 WINDOW_NOTICE_CHANGED:NONE when no current notice was sent', async () => {
    const { repository } = appointmentRepository(windowTx({ liveStops: [] }));
    await expect(repository.recordWindowResponse(answer())).rejects.toThrow(
      'WINDOW_NOTICE_CHANGED:NONE',
    );
  });

  it('keeps the 20:00 D-1 close', async () => {
    const { repository } = appointmentRepository(windowTx());
    await expect(
      repository.recordWindowResponse(
        answer({ now: new Date('2026-12-14T13:00:00.000Z') }),
      ),
    ).rejects.toThrow('WINDOW_RESPONSE_CLOSED');
  });

  it('OK stores the notice and its window and changes nothing else', async () => {
    const tx = windowTx();
    const { repository } = appointmentRepository(tx);
    const result = await repository.recordWindowResponse(
      answer({ response: 'OK' }),
    );
    expect(result).toMatchObject({ windowNoticeId: NOTICE_NEW });
    expect(result.deliveryUnscheduled).toBeUndefined();
    expect(createdEvents(tx)[0].payload_json).toMatchObject({
      noticeId: NOTICE_NEW,
      timeWindow: '09:00–12:00',
    });
    expect(tx.appointments.update).not.toHaveBeenCalled();
  });

  it('replays the same request; another notice id is a conflict', async () => {
    const saved = {
      created_at: NOW,
      payload_json: {
        appointmentId: BOOKING,
        customerIdentityId: OWNER,
        response: 'NOT_AVAILABLE',
        note: null,
        noticeId: NOTICE_NEW,
        deliveryUnscheduled: true,
        declineCount: 2,
        homeDeliveryClosed: true,
      },
    };
    const { repository } = appointmentRepository(windowTx({ saved }));
    await expect(
      repository.recordWindowResponse(answer()),
    ).resolves.toMatchObject({
      windowNoticeId: NOTICE_NEW,
      deliveryUnscheduled: true,
      declinesRemaining: 0,
      homeDeliveryClosed: true,
    });
    await expect(
      appointmentRepository(
        windowTx({ saved }),
      ).repository.recordWindowResponse(
        answer({ expectedNoticeId: NOTICE_OLD }),
      ),
    ).rejects.toThrow('The same delivery window response has different data');
  });
});

describe('04b NOT_AVAILABLE before the deadline', () => {
  it('first decline: off the DRAFT trip, no fee, not a failed attempt, invitation to rebook', async () => {
    const tx = windowTx();
    const { repository, clock } = appointmentRepository(tx);
    const result = await repository.recordWindowResponse(answer());
    expect(result).toMatchObject({
      deliveryUnscheduled: true,
      declinesRemaining: 1,
      homeDeliveryClosed: false,
    });
    expect(tx.delivery_trip_stops.update).toHaveBeenCalledWith({
      where: { id: STOP_NEW },
      data: { removed_at: NOW },
    });
    expect(tx.appointments.update).toHaveBeenCalledWith({
      where: { id: BOOKING },
      data: { status: 'CANCELLED_BY_CUSTOMER' },
    });
    // Same attempt back to waiting for a date: no new (paid) attempt, no failure recorded.
    expect(tx.deliveries.create).not.toHaveBeenCalled();
    const [reset] = tx.deliveries.update.mock.calls[0] as [
      { data: Record<string, unknown> },
    ];
    expect(reset.data).toMatchObject({ status: 'CREATED' });
    expect(reset.data).not.toHaveProperty('failure_reason');
    expect(reset.data).not.toHaveProperty('adjustment_amount');
    const events = createdEvents(tx);
    expect(events).toContainEqual(
      expect.objectContaining({
        event_type: 'DELIVERY_REBOOK_EMAIL',
        delivery_id: DELIVERY,
        dedupe_key: `DELIVERY_INCIDENT_REBOOK:${DELIVERY}:${REQUEST}`,
        payload_json: {
          notice: 'CUSTOMER_DECLINED',
          deliveryDate: '2026-12-15',
        },
      }),
    );
    const response = events.find(
      (event) => event.event_type === 'DELIVERY_WINDOW_RESPONSE',
    );
    expect(response?.payload_json).toMatchObject({
      deliveryUnscheduled: true,
      declineCount: 1,
      homeDeliveryClosed: false,
    });
    expect(clock.record).toHaveBeenCalledWith(
      tx,
      ORDER,
      { type: 'RESUME' },
      NOW,
    );
  });

  it('second decline is the last: home delivery closed, order routed to Store pickup', async () => {
    const tx = windowTx({ declines: 1 });
    const { repository, clock } = appointmentRepository(tx);
    const result = await repository.recordWindowResponse(answer());
    expect(result).toMatchObject({
      deliveryUnscheduled: true,
      declinesRemaining: 0,
      homeDeliveryClosed: true,
    });
    expect(tx.deliveries.update).toHaveBeenLastCalledWith({
      where: { id: DELIVERY },
      data: { status: 'CANCELLED', updated_at: NOW },
    });
    const events = createdEvents(tx);
    for (const type of ['DELIVERY_PICKUP_PENDING', 'DELIVERY_PICKUP_READY'])
      expect(events).toContainEqual(
        expect.objectContaining({
          event_type: type,
          delivery_id: DELIVERY,
          dedupe_key: `${type}:${DELIVERY}`,
          payload_json: { notice: 'DECLINE_LIMIT' },
        }),
      );
    expect(events.map((event) => event.event_type)).not.toContain(
      'DELIVERY_REBOOK_EMAIL',
    );
    expect(clock.record).toHaveBeenCalledWith(
      tx,
      ORDER,
      { type: 'END', reason: 'SWITCHED_TO_PICKUP' },
      NOW,
    );
  });

  it('a published trip stays locked: the answer is only recorded', async () => {
    const tx = windowTx({ tripStatus: 'PUBLISHED' });
    const { repository } = appointmentRepository(tx);
    const result = await repository.recordWindowResponse(answer());
    expect(result).toMatchObject({ deliveryUnscheduled: false });
    expect(result.declinesRemaining).toBeUndefined();
    expect(tx.appointments.update).not.toHaveBeenCalled();
    expect(tx.delivery_trip_stops.update).not.toHaveBeenCalled();
    expect(createdEvents(tx).map((event) => event.event_type)).toEqual([
      'DELIVERY_WINDOW_RESPONSE',
    ]);
  });

  it('a new home-delivery booking after two declines is 409 DELIVERY_DECLINE_LIMIT_REACHED', async () => {
    const tx = windowTx({ declines: 2 });
    tx.appointments.findFirst.mockResolvedValue(null);
    const { repository } = appointmentRepository(tx);
    await expect(
      repository.schedule({ orderId: ORDER } as never),
    ).rejects.toThrow(new ConflictException(DELIVERY_DECLINE_LIMIT_REACHED));
  });

  it('the Store pickup switch accepts the cancelled attempt of a closed order', async () => {
    const prisma = {
      deliveries: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce({ id: DELIVERY })
          .mockResolvedValueOnce({ id: DELIVERY }),
      },
      fulfillment_events: { count: jest.fn().mockResolvedValue(2) },
    };
    const repository = new PrismaDeliveryHandoverRepository(
      prisma as unknown as LegacyPrismaService,
      {} as BookingClockRecorder,
      {} as SystemConfigurationReader,
    );
    await expect(
      repository.checkPickupFallback(ORDER, DELIVERY),
    ).resolves.toEqual({ ready: true });
  });
});

const order = (overrides: Partial<GetPickupOrderContextResponse> = {}) =>
  ({
    orderId: ORDER,
    ownerIdentityId: OWNER,
    fulfillmentMode: 'PICKUP',
    status: 'READY_FOR_HANDOVER',
    pickupBlocked: false,
    ...overrides,
  }) as GetPickupOrderContextResponse;

describe('04 / 04b use case', () => {
  function useCases(declines: number) {
    const appointments = {
      countDeclines: jest.fn().mockResolvedValue(declines),
      recordWindowResponse: jest.fn(),
    };
    const orders = { getContext: jest.fn().mockResolvedValue(order()) };
    return {
      appointments,
      useCases: new DeliveryAppointmentUseCases(
        appointments as unknown as DeliveryAppointmentRepository,
        orders as unknown as OrderMilestones,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
      ),
    };
  }

  it('window response without expectedNoticeId is a 400', async () => {
    const { useCases: target, appointments } = useCases(0);
    await expect(
      target.respondToWindow(
        {
          actor: { userId: OWNER },
          orderId: ORDER,
          requestId: REQUEST,
          response: 'OK',
        },
        OWNER,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(appointments.recordWindowResponse).not.toHaveBeenCalled();
  });

  it('booking after two declines says DELIVERY_DECLINE_LIMIT_REACHED even once the order is Store pickup', async () => {
    const { useCases: target } = useCases(2);
    await expect(
      target.set(
        {
          actor: { userId: OWNER },
          orderId: ORDER,
          requestId: REQUEST,
          date: '2026-12-20',
          latitude: 10.77,
          longitude: 106.7,
        },
        OWNER,
      ),
    ).rejects.toThrow(new ConflictException(DELIVERY_DECLINE_LIMIT_REACHED));
  });
});

describe('04 D-1 notice link', () => {
  it('Operations sends the notice id in the D-1 action path, unchanged by an email retry', async () => {
    const enqueue = jest
      .fn()
      .mockResolvedValue({ notificationIds: ['n-1'], createdCount: 1 });
    const repository = {
      hasHandover: jest.fn().mockResolvedValue(false),
      getCurrentDeliveryDate: jest.fn().mockResolvedValue('2026-12-15'),
      isDeliveryWindowCurrent: jest.fn().mockResolvedValue(true),
      markDeliveryWindowSent: jest.fn().mockResolvedValue(undefined),
    };
    const delivery = {
      enqueue,
      status: jest
        .fn()
        .mockResolvedValue({ status: 'SENT', sentAt: NOW.toISOString() }),
    };
    const orders = {
      getContext: jest.fn().mockResolvedValue(
        order({
          fulfillmentMode: 'DELIVERY',
          orderNumber: 'MEM-1',
        }),
      ),
    };
    const target = new ProcessPickupNotificationUseCase(
      repository as unknown as PickupNotificationRepository,
      delivery as unknown as PickupNotificationDelivery,
      orders as unknown as OrderMilestones,
      {} as ConfigService,
      {} as PickupCalendar,
      {} as DeliveryFeasibility,
      {} as FinalQcUseCases,
    );
    for (const noticeAttempt of [undefined, 2])
      await target.process(
        {
          id: NOTICE_NEW,
          orderId: ORDER,
          eventType: 'DELIVERY_REMINDER_D1',
          appointmentId: BOOKING,
          timeWindow: '09:00–12:00',
          tripId: TRIP_NEW,
          stopId: STOP_NEW,
          dedupeKey: `DELIVERY_REMINDER_D1:${TRIP_NEW}:${BOOKING}:${STOP_NEW}`,
          noticeAttempt,
        },
        NOW,
      );
    const sent = enqueue.mock.calls.map(
      ([request]) => request as EnqueueNotificationRequest,
    );
    expect(sent.map(({ variables }) => variables.actionPath)).toEqual([
      `/orders/${ORDER}/delivery?notice=${NOTICE_NEW}`,
      `/orders/${ORDER}/delivery?notice=${NOTICE_NEW}`,
    ]);
    expect(sent[1].eventKey).toMatch(/:retry:2$/);
    expect(sent[0].userId).toBe(OWNER);
    expect(delivery.status).toHaveBeenCalledWith('n-1');
  });
});
