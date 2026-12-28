import { randomUUID } from 'node:crypto';
import type { ConfigService } from '@nestjs/config';
import type {
  EnqueueNotificationRequest,
  GetPickupOrderContextResponse,
} from '@app/contracts';
import type { Prisma } from '../../../generated/legacy/client';
import type { ClaimResolutionRepository } from '../after-sales/claims/application/claim-resolution.repository';
import type { DeliveryFeasibility } from '../fulfillment/appointments/application/delivery-feasibility.port';
import { ProcessPickupNotificationUseCase } from '../fulfillment/appointments/application/process-pickup-notification.use-case';
import type { PickupCalendar } from '../fulfillment/appointments/application/pickup-calendar';
import type { PickupNotificationDelivery } from '../fulfillment/appointments/application/pickup-notification-delivery.port';
import type {
  PickupEmailEvent,
  PickupNotificationRepository,
} from '../fulfillment/appointments/application/pickup-notification.repository';
import { queueProductionNotice } from '../fulfillment/shared/production-notices/production-notice-events';
import type { OrderMilestones } from '../shared/order-milestones/order-milestones.port';
import type { FinalQcUseCases } from './final-qc/application/final-qc.use-cases';
import { WorkOrderExecutionUseCases } from './work-orders/application/work-order-execution.use-cases';
import type {
  ProductionMaterials,
  WorkOrderRepository,
} from './work-orders/application/work-order.repository';

// Phase 5 (plan notification-realtime-push, decision N4): production inbox notices go through the
// fulfillment_events outbox and reach Experience without email.

const ORDER_ID = randomUUID();
const OWNER_ID = randomUUID();
const JEWELER_ID = randomUUID();
const WORK_ORDER_ID = randomUUID();

describe('queueProductionNotice', () => {
  it('writes one outbox row keyed by the event id, skipping duplicates', async () => {
    const createMany = jest.fn().mockResolvedValue({ count: 1 });
    const db = {
      fulfillment_events: { createMany },
    } as unknown as Prisma.TransactionClient;
    const assignmentId = randomUUID();
    await queueProductionNotice(db, {
      type: 'WORK_ORDER_ASSIGNED',
      orderId: ORDER_ID,
      dedupeKey: `WORK_ORDER_ASSIGNED:${assignmentId}`,
      jewelerUserId: JEWELER_ID,
      workOrderId: WORK_ORDER_ID,
      workOrderNo: 'WO-1',
    });
    expect(createMany).toHaveBeenCalledWith({
      data: [
        {
          order_id: ORDER_ID,
          event_type: 'WORK_ORDER_ASSIGNED',
          dedupe_key: `WORK_ORDER_ASSIGNED:${assignmentId}`,
          payload_json: {
            jewelerUserId: JEWELER_ID,
            workOrderId: WORK_ORDER_ID,
            workOrderNo: 'WO-1',
          },
          due_at: expect.any(Date) as unknown,
        },
      ],
      skipDuplicates: true,
    });
  });
});

describe('ProcessPickupNotificationUseCase production notices', () => {
  function setup(order: Partial<GetPickupOrderContextResponse> = {}) {
    const sent: EnqueueNotificationRequest[] = [];
    const delivery = {
      configured: true,
      enqueue: jest.fn((request: EnqueueNotificationRequest) => {
        sent.push(request);
        return Promise.resolve({
          notificationIds: [randomUUID()],
          createdCount: 1,
        });
      }),
    };
    const repository = { finish: jest.fn().mockResolvedValue(undefined) };
    const orders = {
      getContext: jest.fn().mockResolvedValue({
        orderId: ORDER_ID,
        orderNumber: 'MEM-001',
        ownerIdentityId: OWNER_ID,
        status: 'IN_PRODUCTION',
        fulfillmentMode: 'PICKUP',
        ...order,
      }),
    };
    const useCase = new ProcessPickupNotificationUseCase(
      repository as unknown as PickupNotificationRepository,
      delivery as unknown as PickupNotificationDelivery,
      orders as unknown as OrderMilestones,
      {} as ConfigService,
      {} as PickupCalendar,
      {} as DeliveryFeasibility,
      {} as FinalQcUseCases,
    );
    return { useCase, sent, delivery, repository, orders };
  }

  const event = (overrides: Partial<PickupEmailEvent>): PickupEmailEvent => ({
    id: randomUUID(),
    orderId: ORDER_ID,
    eventType: 'WORK_ORDER_ASSIGNED',
    ...overrides,
  });

  it('sends WORK_ORDER_ASSIGNED to the assigned jeweler user id, inbox only', async () => {
    const t = setup();
    const assignmentId = randomUUID();
    await t.useCase.process(
      event({
        dedupeKey: `WORK_ORDER_ASSIGNED:${assignmentId}`,
        jewelerUserId: JEWELER_ID,
        workOrderId: WORK_ORDER_ID,
        workOrderNo: 'WO-1',
      }),
    );
    expect(t.sent).toEqual([
      {
        eventKey: `WORK_ORDER_ASSIGNED:${assignmentId}`,
        notificationType: 'WORK_ORDER_ASSIGNED',
        userId: JEWELER_ID,
        variables: {
          workOrderNo: 'WO-1',
          actionPath: `/work-orders/${WORK_ORDER_ID}`,
        },
      },
    ]);
    expect(t.orders.getContext).not.toHaveBeenCalled();
    expect(t.repository.finish).toHaveBeenCalledTimes(1);
  });

  it('J-BE-07: sends PRODUCTION_INCIDENT_RESOLVED to the jeweler holding the Work Order', async () => {
    const t = setup();
    const exceptionId = randomUUID();
    await t.useCase.process(
      event({
        eventType: 'PRODUCTION_INCIDENT_RESOLVED',
        dedupeKey: `PRODUCTION_INCIDENT_RESOLVED:${exceptionId}`,
        jewelerUserId: JEWELER_ID,
        workOrderId: WORK_ORDER_ID,
        workOrderNo: 'WO-1',
      }),
    );
    expect(t.sent).toEqual([
      {
        eventKey: `PRODUCTION_INCIDENT_RESOLVED:${exceptionId}`,
        notificationType: 'PRODUCTION_INCIDENT_RESOLVED',
        userId: JEWELER_ID,
        variables: {
          workOrderNo: 'WO-1',
          actionPath: `/work-orders/${WORK_ORDER_ID}`,
        },
      },
    ]);
    expect(t.repository.finish).toHaveBeenCalledTimes(1);
  });

  it('drops a QC_REWORK_REQUIRED event without a jeweler (never broadcast)', async () => {
    const t = setup();
    await t.useCase.process(
      event({
        eventType: 'QC_REWORK_REQUIRED',
        dedupeKey: `QC_REWORK_REQUIRED:${randomUUID()}`,
        workOrderId: WORK_ORDER_ID,
        workOrderNo: 'WO-1',
      }),
    );
    expect(t.sent).toHaveLength(0);
    expect(t.repository.finish).toHaveBeenCalledTimes(1);
  });

  it('sends ORDER_IN_PRODUCTION to the order owner, not for a cancelled order', async () => {
    const t = setup();
    await t.useCase.process(
      event({
        eventType: 'ORDER_IN_PRODUCTION',
        dedupeKey: `ORDER_IN_PRODUCTION:${ORDER_ID}`,
      }),
    );
    expect(t.sent).toEqual([
      {
        eventKey: `ORDER_IN_PRODUCTION:${ORDER_ID}`,
        notificationType: 'ORDER_IN_PRODUCTION',
        userId: OWNER_ID,
        variables: { orderCode: 'MEM-001', actionPath: `/orders/${ORDER_ID}` },
      },
    ]);

    const cancelled = setup({ status: 'CANCELLED' });
    await cancelled.useCase.process(
      event({
        eventType: 'ORDER_IN_PRODUCTION',
        dedupeKey: `ORDER_IN_PRODUCTION:${ORDER_ID}`,
      }),
    );
    expect(cancelled.sent).toHaveLength(0);
    expect(cancelled.repository.finish).toHaveBeenCalledTimes(1);
  });

  it('tells the shipper about a trip, a reassignment, a reschedule and a revoked stop', async () => {
    const t = setup();
    const tripId = randomUUID();
    const deliveryId = randomUUID();
    const shipperUserId = randomUUID();
    Object.assign(t.repository, {
      isTripPublished: jest.fn().mockResolvedValue(true),
    });
    for (const eventType of [
      'SHIPPER_TRIP_PUBLISHED',
      'SHIPPER_TRIP_REASSIGNED',
      'SHIPPER_DELIVERY_RESCHEDULED',
      'SHIPPER_ASSIGNMENT_REVOKED',
    ] as const)
      await t.useCase.process(
        event({
          eventType,
          tripId,
          deliveryId,
          shipperUserId,
          tripDate: '2026-12-30',
        }),
      );
    expect(
      t.sent.map(({ notificationType, eventKey }) => [
        notificationType,
        eventKey,
      ]),
    ).toEqual([
      [
        'DELIVERY_TRIP_ASSIGNED',
        `delivery-trip-announced:${tripId}:${shipperUserId}`,
      ],
      [
        'DELIVERY_TRIP_REASSIGNED',
        `delivery-trip-reassigned:${tripId}:${shipperUserId}`,
      ],
      ['DELIVERY_RESCHEDULED', `delivery-trip-rescheduled:${tripId}`],
      [
        'DELIVERY_ASSIGNMENT_REVOKED',
        `delivery-assignment-revoked:${tripId}:${deliveryId}`,
      ],
    ]);
    for (const request of t.sent) {
      expect(request.userId).toBe(shipperUserId);
      expect(request.variables).toEqual({
        tripDate: '2026-12-30',
        actionPath: `/shipper/trips/${tripId}`,
      });
    }
  });

  it('sends the unclaimed review to every active Manager', async () => {
    const t = setup({ status: 'READY_FOR_HANDOVER' });
    Object.assign(t.repository, {
      hasHandover: jest.fn().mockResolvedValue(false),
      openReview: jest.fn().mockResolvedValue(undefined),
    });
    await t.useCase.process(event({ eventType: 'PICKUP_REVIEW_30' }));
    expect(t.sent).toEqual([
      {
        eventKey: `PICKUP_REVIEW_30:${ORDER_ID}`,
        notificationType: 'UNCLAIMED_MANAGER_REVIEW',
        roleCode: 'MANAGER',
        variables: {
          orderCode: 'MEM-001',
          ringLabel: 'nhẫn trong đơn MEM-001',
          actionPath: `/admin/orders/${ORDER_ID}`,
        },
      },
    ]);
  });

  it('keeps the outbox row for a retry when Experience fails', async () => {
    const t = setup();
    t.delivery.enqueue.mockRejectedValueOnce(new Error('UNAVAILABLE'));
    await expect(
      t.useCase.process(
        event({
          dedupeKey: `WORK_ORDER_ASSIGNED:${randomUUID()}`,
          jewelerUserId: JEWELER_ID,
          workOrderId: WORK_ORDER_ID,
          workOrderNo: 'WO-1',
        }),
      ),
    ).rejects.toThrow('UNAVAILABLE');
    expect(t.repository.finish).not.toHaveBeenCalled();
  });
});

describe('WorkOrderExecutionUseCases.start ORDER_IN_PRODUCTION', () => {
  function setup(orderStatus: string) {
    const workOrders = {
      findClaimWorkOrder: jest.fn().mockResolvedValue(undefined),
      findCorrectionStartTarget: jest.fn().mockResolvedValue(undefined),
      start: jest.fn().mockResolvedValue({
        workOrderId: WORK_ORDER_ID,
        orderId: ORDER_ID,
        status: 'IN_PROGRESS',
      }),
      recordOrderInProduction: jest.fn().mockResolvedValue(undefined),
    };
    const orders = {
      markProductionStarted: jest
        .fn()
        .mockResolvedValue({ orderId: ORDER_ID, status: orderStatus }),
    };
    const useCases = new WorkOrderExecutionUseCases(
      workOrders as unknown as WorkOrderRepository,
      {} as ClaimResolutionRepository,
      orders as unknown as OrderMilestones,
      {} as ProductionMaterials,
    );
    return { useCases, workOrders };
  }

  it('queues the customer notice after Commerce moved the order to IN_PRODUCTION', async () => {
    const t = setup('IN_PRODUCTION');
    await expect(
      t.useCases.start(WORK_ORDER_ID, JEWELER_ID),
    ).resolves.toMatchObject({ orderStatus: 'IN_PRODUCTION' });
    expect(t.workOrders.recordOrderInProduction).toHaveBeenCalledWith(ORDER_ID);
  });

  it('never fails the start when the notice cannot be queued', async () => {
    const t = setup('IN_PRODUCTION');
    t.workOrders.recordOrderInProduction.mockRejectedValueOnce(
      new Error('db down'),
    );
    await expect(
      t.useCases.start(WORK_ORDER_ID, JEWELER_ID),
    ).resolves.toMatchObject({ orderStatus: 'IN_PRODUCTION' });
  });

  it('queues nothing when the order is not IN_PRODUCTION', async () => {
    const t = setup('PRODUCTION_AUTHORIZED');
    await t.useCases.start(WORK_ORDER_ID, JEWELER_ID);
    expect(t.workOrders.recordOrderInProduction).not.toHaveBeenCalled();
  });
});
