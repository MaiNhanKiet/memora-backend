import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import type {
  DecideDeliveryChangeRequest,
  DeliveryChangeAddress,
  DeliveryChangeDetail,
  DeliveryChangeRecipient,
  DeliveryChangeStatus,
  RequestDeliveryChangeRequest,
} from '@app/contracts';
import {
  ORDER_MILESTONES,
  type OrderMilestones,
} from '../../../shared/order-milestones/order-milestones.port';
import { assertDeliveryWardServed } from '../../delivery-areas/application/delivery-ward-catalog';
import {
  DELIVERY_FEASIBILITY,
  type DeliveryFeasibility,
} from './delivery-feasibility.port';
import { assertDeliveryServiceArea } from './delivery-service-area';

export const DELIVERY_CHANGES = Symbol('DELIVERY_CHANGES');

export interface DeliveryChangeRepository {
  findForOrder(orderId: string): Promise<{
    approved?: {
      approvalId: string;
      address?: DeliveryChangeAddress;
      recipient?: DeliveryChangeRecipient;
    };
    latest?: DeliveryChangeStatus;
  }>;
  list(orderId: string): Promise<DeliveryChangeDetail[]>;
  request(
    request: Omit<RequestDeliveryChangeRequest, 'actor'>,
    ownerId: string,
  ): Promise<DeliveryChangeStatus>;
  decide(
    request: Omit<DecideDeliveryChangeRequest, 'actor'>,
    staffId: string,
  ): Promise<DeliveryChangeStatus>;
}

const HCM_NAMES = new Set([
  'hcm',
  'tphcm',
  'hochiminh',
  'tphochiminh',
  'thanhphohochiminh',
  'hochiminhcity',
]);

@Injectable()
export class DeliveryChangeUseCases {
  constructor(
    @Inject(DELIVERY_CHANGES)
    private readonly changes: DeliveryChangeRepository,
    @Inject(ORDER_MILESTONES) private readonly orders: OrderMilestones,
    @Inject(DELIVERY_FEASIBILITY) private readonly routes: DeliveryFeasibility,
  ) {}

  /** Manager view of every change request of an order, newest first. */
  async list(orderId: string) {
    if (!isUUID(orderId))
      throw new BadRequestException('Invalid delivery change identifiers');
    const order = await this.orders.getContext(orderId.toLowerCase());
    return {
      items: await this.changes.list(order.orderId),
    };
  }

  async request(request: RequestDeliveryChangeRequest, ownerId: string) {
    this.validateIds(
      request.orderId,
      request.requestId,
      request.expectedAppointmentId,
    );
    const order = await this.verifyOrder(
      request.orderId.toLowerCase(),
      ownerId,
    );
    if (!request.address && !request.recipient)
      throw new BadRequestException(
        'A delivery address or recipient change is required',
      );
    const address = request.address && this.validateAddress(request.address);
    // Checked when the customer asks, outside the DB transaction; approval reuses this vetted point.
    if (address) await assertDeliveryServiceArea(this.routes, address);
    const recipient =
      request.recipient && this.validateRecipient(request.recipient);
    return this.changes.request(
      {
        orderId: order.orderId,
        requestId: request.requestId.toLowerCase(),
        expectedAppointmentId: request.expectedAppointmentId?.toLowerCase(),
        address,
        recipient,
      },
      ownerId,
    );
  }

  async decide(request: DecideDeliveryChangeRequest, staffId: string) {
    this.validateIds(
      request.orderId,
      request.requestId,
      request.expectedAppointmentId,
    );
    const reason = request.reason?.trim();
    if (
      (request.decision !== 'APPROVE' && request.decision !== 'REJECT') ||
      !reason ||
      reason.length > 1000
    )
      throw new BadRequestException(
        'Approval decision and reason are required',
      );
    const order = await this.verifyOrder(request.orderId.toLowerCase());
    return this.changes.decide(
      {
        orderId: order.orderId,
        requestId: request.requestId.toLowerCase(),
        expectedAppointmentId: request.expectedAppointmentId?.toLowerCase(),
        decision: request.decision,
        reason,
      },
      staffId,
    );
  }

  private async verifyOrder(orderId: string, ownerId?: string) {
    const order = await this.orders.getContext(orderId);
    if (ownerId && order.ownerIdentityId !== ownerId)
      throw new NotFoundException('Delivery order not found');
    if (
      order.fulfillmentMode !== 'DELIVERY' ||
      order.status !== 'READY_FOR_HANDOVER' ||
      order.pickupBlocked ||
      !order.finalConfirmationId
    )
      throw new ConflictException(
        'Order is not eligible for a delivery change',
      );
    return order;
  }

  private validateIds(
    orderId: string,
    requestId: string,
    appointmentId?: string,
  ) {
    if (
      !isUUID(orderId) ||
      !isUUID(requestId) ||
      (appointmentId !== undefined && !isUUID(appointmentId))
    )
      throw new BadRequestException('Invalid delivery change identifiers');
  }

  private validateAddress({
    street,
    city,
    ward,
    district,
    wardCode,
    latitude,
    longitude,
  }: DeliveryChangeAddress) {
    const normalizedCity = city
      ?.normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[\s.-]/gu, '');
    if (
      !street?.trim() ||
      street.length > 250 ||
      !HCM_NAMES.has(normalizedCity) ||
      (ward?.length ?? 0) > 100 ||
      (district?.length ?? 0) > 100 ||
      (wardCode?.length ?? 0) > 20 ||
      !Number.isFinite(latitude) ||
      latitude < -90 ||
      latitude > 90 ||
      !Number.isFinite(longitude) ||
      longitude < -180 ||
      longitude > 180 ||
      (latitude === 0 && longitude === 0)
    )
      throw new BadRequestException(
        'Valid Ho Chi Minh City address and pinned location are required',
      );
    const normalizedWardCode = wardCode?.trim() || undefined;
    assertDeliveryWardServed(normalizedWardCode);
    return {
      street: street.trim(),
      city: city.trim(),
      ward: ward?.trim(),
      district: district?.trim(),
      wardCode: normalizedWardCode,
      latitude,
      longitude,
    };
  }

  private validateRecipient({ name, phone }: DeliveryChangeRecipient) {
    if (
      !name?.trim() ||
      name.length > 150 ||
      !phone ||
      phone.length > 30 ||
      !/^[+\d][\d ().-]{6,29}$/.test(phone)
    )
      throw new BadRequestException(
        'Valid delivery recipient and phone are required',
      );
    return { name: name.trim(), phone: phone.trim() };
  }
}
