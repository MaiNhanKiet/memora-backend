import type {
  AssignedDelivery,
  DeliveryAssignmentStatus,
  DeliveryRecipient,
  DeliverySummary,
  DeliveryWindow,
  ListDeliveriesResponse,
  OrderDeliveryAddress,
} from '@app/contracts';

export const DELIVERY_REPOSITORY = Symbol('DELIVERY_REPOSITORY');
export const DELIVERY_STAFF_AUTHORIZATION = Symbol(
  'DELIVERY_STAFF_AUTHORIZATION',
);

export interface DeliveryDraft {
  readonly orderId: string;
  readonly window?: DeliveryWindow;
  readonly recipient: DeliveryRecipient;
  readonly address: OrderDeliveryAddress;
}

export interface DeliveryAssignmentRecord extends DeliverySummary {
  readonly assignedAt?: string;
}

export interface DeliveryListFilters {
  readonly status?: DeliveryAssignmentStatus;
  readonly assignee?: string;
  readonly page: number;
  readonly limit: number;
}

export interface DeliveryRepository {
  getScheduledDeliverySnapshot(
    orderId: string,
  ): Promise<Pick<DeliveryDraft, 'address' | 'recipient'> | undefined>;
  findFirstForOrder(orderId: string): Promise<AssignedDelivery | undefined>;
  createFirst(
    draft: DeliveryDraft,
  ): Promise<{ delivery: AssignedDelivery; created: boolean }>;
  findForAssignment(
    deliveryId: string,
  ): Promise<DeliveryAssignmentRecord | undefined>;
  assignFirst(
    deliveryId: string,
    staffId: string,
    actorId: string,
  ): Promise<DeliveryAssignmentRecord | undefined>;
  list(filters: DeliveryListFilters): Promise<ListDeliveriesResponse>;
  listAssigned(
    staffId: string,
    assignedOnly: boolean,
  ): Promise<readonly AssignedDelivery[]>;
}

export interface DeliveryStaffAuthorization {
  requireEligible(staffId: string): Promise<void>;
}
