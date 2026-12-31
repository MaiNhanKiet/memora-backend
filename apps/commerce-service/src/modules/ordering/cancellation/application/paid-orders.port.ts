import type { ErrorReason } from '@app/common';
import type { IssuedPartDecision } from '@app/contracts';
import type { ShortenedTrip } from '../../../shared/deliveries/close-gap';
import type { EndedWork } from '../../../shared/ring-production/end-production';
import type { ShortOrder } from '../../../shared/stock-levels/write-shortages';

export const PAID_ORDERS = Symbol('PAID_ORDERS');

export interface StaffCancel {
  readonly orderId: string;
  readonly reason: string;
  readonly refundVnd: bigint;
  readonly customerAgreed: boolean;
  readonly issuedParts: readonly IssuedPartDecision[];
  readonly actorUserId: string;
  readonly now: Date;
}

export interface PaidOrders {
  /** In one transaction with all that follows. `refused`: a code of ORDER_REASONS, nothing changed. */
  cancel(input: StaffCancel): Promise<
    | {
        readonly paidVnd: bigint;
        /** Nobody came for the rings, so this much of the deposit stays with the store. */
        readonly keptDepositVnd?: bigint;
        readonly shortOrders: readonly ShortOrder[];
        readonly endedWork: readonly EndedWork[];
        /** Its shipper hears of it. */
        readonly shortenedTrip?: ShortenedTrip;
      }
    | { readonly refused: string; readonly details?: readonly ErrorReason[] }
  >;
}
