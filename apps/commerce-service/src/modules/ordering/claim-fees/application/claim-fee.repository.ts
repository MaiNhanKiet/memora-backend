import type { payments } from '../../../../../generated/prisma/client';
import type { PaymentToPay } from '../../shared/application/payment-qrs';
import type {
  NoticedOrder,
  ReceivedMoney,
} from '../../shared/application/received-money';

export const CLAIM_FEE_REPOSITORY = Symbol('CLAIM_FEE_REPOSITORY');

/** The QR of a fee that can still be paid. */
export interface OpenFee {
  readonly orderId: string;
  readonly paymentId: string;
  readonly requestCode: string;
}

export interface PaidClaim {
  readonly id: string;
  readonly code: string;
  readonly requesterId: string;
}

/** Money that nobody asked for. A Manager gives it back. */
export interface ExtraMoney {
  readonly amountVnd: bigint;
  readonly cause: 'FEE_PAID_TWICE' | 'FEE_WRONG_AMOUNT';
}

export type FeeReceipt =
  /** The fee is paid. */
  | {
      readonly kind: 'APPLIED';
      readonly paymentId: string;
      readonly order: NoticedOrder;
      readonly claim: PaidClaim;
      readonly extra?: ExtraMoney;
    }
  /** It does not pay the fee. */
  | {
      readonly kind: 'EXTRA';
      readonly paymentId: string;
      readonly order: NoticedOrder;
      readonly extra: ExtraMoney;
    }
  /** Known already. */
  | { readonly kind: 'REPEATED' }
  /** Not what the QR asks for. It is looked at again when the QR is closed. */
  | { readonly kind: 'OTHER_AMOUNT' }
  /** No fee has this code. */
  | { readonly kind: 'UNKNOWN' };

/** Every change is one transaction: the order of the ring is locked, and then the claim. */
export interface ClaimFeeRepository {
  /**
   * The one open QR of a claim, for its whole fee. `outdated`: it has to be closed first. Throws a `Refusal`
   * with a code of CLAIM_REASONS.
   */
  open(input: {
    readonly claimId: string;
    readonly requesterId?: string;
    readonly actorUserId: string;
    readonly minutes: number;
    readonly now: Date;
  }): Promise<
    { readonly payment: PaymentToPay } | { readonly outdated: OpenFee }
  >;
  /** `isFinal`: PayOS takes no more money for this code, so another amount is settled too. */
  receive(
    money: ReceivedMoney,
    options: { readonly isFinal: boolean; readonly now: Date },
  ): Promise<FeeReceipt>;
  /** Nobody paid it and nobody can any more. Nothing when it changed meanwhile. */
  expire(fee: OpenFee): Promise<void>;
  /** The oldest first. */
  listExpired(now: Date, limit: number): Promise<OpenFee[]>;
  find(paymentId: string): Promise<payments>;
}
