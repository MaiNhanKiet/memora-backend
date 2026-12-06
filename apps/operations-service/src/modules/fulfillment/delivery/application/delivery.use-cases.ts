import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { isISO8601, isUUID } from 'class-validator';
import {
  DELIVERY_ASSIGNMENT_STATUSES,
  type AssignedDelivery,
  type AssignDeliveryRequest,
  type AssignDeliveryResponse,
  type CreateDeliveryRequest,
  type DeliveryWindow,
  type ListAssignedDeliveriesRequest,
  type ListDeliveriesRequest,
  type OrderDeliveryAddress,
} from '@app/contracts';
import { getRequestId } from '@app/logger';
import {
  ORDER_MILESTONES,
  type OrderMilestones,
} from '../../../shared/order-milestones/order-milestones.port';
import {
  DELIVERY_REPOSITORY,
  DELIVERY_STAFF_AUTHORIZATION,
  type DeliveryAssignmentRecord,
  type DeliveryRepository,
  type DeliveryStaffAuthorization,
} from './delivery.repository';

const CLOCK_TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const ADDRESS_FIELDS = ['street', 'city', 'ward', 'district'] as const;

function validateWindow(window: DeliveryWindow | undefined): void {
  if (window === undefined) return;
  if (
    !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(window.date) ||
    !isISO8601(window.date, { strict: true }) ||
    !CLOCK_TIME.test(window.startTime) ||
    !CLOCK_TIME.test(window.endTime) ||
    window.startTime < '09:00' ||
    window.endTime > '18:00' ||
    window.startTime >= window.endTime
  ) {
    throw new BadRequestException('Invalid delivery window');
  }
}

function matchesAddress(
  actual: OrderDeliveryAddress,
  expected: OrderDeliveryAddress,
): boolean {
  return ADDRESS_FIELDS.every(
    (field) => (expected[field]?.trim() || undefined) === actual[field],
  );
}

function assertSnapshotMatches(
  request: CreateDeliveryRequest,
  delivery: Pick<AssignedDelivery, 'address' | 'recipient'>,
): void {
  if (
    (request.recipient &&
      (request.recipient.name?.trim() !== delivery.recipient.name ||
        request.recipient.phone?.trim() !== delivery.recipient.phone)) ||
    (request.address && !matchesAddress(delivery.address, request.address))
  ) {
    throw new ConflictException(
      'Recipient or address does not match the confirmed order',
    );
  }
}

function assertRetryMatches(
  request: CreateDeliveryRequest,
  delivery: AssignedDelivery,
): void {
  assertSnapshotMatches(request, delivery);
  const saved = delivery.summary.window;
  if (
    request.window?.date !== saved?.date ||
    request.window?.startTime !== saved?.startTime ||
    request.window?.endTime !== saved?.endTime
  ) {
    throw new ConflictException(
      'The first delivery already has a different window',
    );
  }
}

function toAssignment(
  record: DeliveryAssignmentRecord,
  staffId: string,
): AssignDeliveryResponse {
  if (
    record.status !== 'ASSIGNED' ||
    record.staffId !== staffId ||
    !record.assignedAt
  ) {
    throw new ConflictException('Delivery is unavailable for first assignment');
  }
  return {
    deliveryId: record.deliveryId,
    staffId,
    assignedAt: record.assignedAt,
    status: record.status,
  };
}

@Injectable()
export class DeliveryUseCases {
  private readonly logger = new Logger(DeliveryUseCases.name);

  constructor(
    @Inject(DELIVERY_REPOSITORY)
    private readonly repository: DeliveryRepository,
    @Inject(DELIVERY_STAFF_AUTHORIZATION)
    private readonly staff: DeliveryStaffAuthorization,
    @Inject(ORDER_MILESTONES) private readonly orders: OrderMilestones,
  ) {}

  async create(request: CreateDeliveryRequest, actorId: string) {
    if (!isUUID(request.orderId))
      throw new BadRequestException('Invalid order id');
    validateWindow(request.window);
    const orderId = request.orderId.toLowerCase();

    const existing = await this.repository.findFirstForOrder(orderId);
    if (existing) {
      assertRetryMatches(request, existing);
      return existing.summary;
    }

    const order = await this.orders.getDeliveryContext({
      orderId,
      actor: request.actor,
    });
    if (
      order.orderId !== orderId ||
      !isUUID(order.finalConfirmationId) ||
      !order.recipientName ||
      !order.recipientPhone ||
      !order.address?.street ||
      !order.address.city
    ) {
      throw new ConflictException(
        'Commerce did not return a confirmed delivery snapshot',
      );
    }
    const booking = await this.repository.getScheduledDeliverySnapshot(orderId);
    if (!booking)
      throw new ConflictException(
        'The order has no current delivery appointment',
      );
    const draft = {
      orderId,
      window: request.window,
      ...booking,
    };
    assertSnapshotMatches(request, draft);

    const { delivery, created } = await this.repository.createFirst(draft);
    assertRetryMatches(request, delivery);
    if (created)
      this.logger.log({
        event: 'delivery_created',
        deliveryId: delivery.summary.deliveryId,
        actorId,
        requestId: getRequestId(),
      });
    return delivery.summary;
  }

  list({ status, assignee, page, limit }: ListDeliveriesRequest) {
    if (
      (status !== undefined &&
        !DELIVERY_ASSIGNMENT_STATUSES.includes(status)) ||
      (assignee !== undefined && !isUUID(assignee)) ||
      !Number.isInteger(page) ||
      page < 1 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100 ||
      (page - 1) * limit > 2_147_483_647
    ) {
      throw new BadRequestException('Invalid delivery filters');
    }
    return this.repository.list({
      status,
      assignee: assignee?.toLowerCase(),
      page,
      limit,
    });
  }

  async assign(request: AssignDeliveryRequest, actorId: string) {
    if (!isUUID(request.deliveryId) || !isUUID(request.staffId)) {
      throw new BadRequestException('Invalid delivery or staff id');
    }
    const deliveryId = request.deliveryId.toLowerCase();
    const staffId = request.staffId.toLowerCase();
    const existing = await this.repository.findForAssignment(deliveryId);
    if (!existing) throw new NotFoundException('Delivery not found');
    if (existing.status !== 'CREATED') return toAssignment(existing, staffId);

    await this.staff.requireEligible(staffId);
    const result = await this.repository.assignFirst(
      deliveryId,
      staffId,
      actorId,
    );
    if (!result) throw new NotFoundException('Delivery not found');
    return toAssignment(result, staffId);
  }

  async listAssigned(
    { status }: ListAssignedDeliveriesRequest,
    actorId: string,
  ) {
    if (status !== undefined && status !== 'ASSIGNED') {
      throw new BadRequestException('Invalid assigned delivery status');
    }
    return {
      deliveries: await this.repository.listAssigned(
        actorId,
        status === 'ASSIGNED',
      ),
    };
  }
}
