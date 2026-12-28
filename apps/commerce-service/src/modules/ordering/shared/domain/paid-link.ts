/** Money that came into one payment link, as PayOS tells it now. */
export interface PaidLink {
  readonly paidVnd: bigint;
  readonly transfers: readonly PayerTransfer[];
}

/** Holds a whole account number: it is never stored, logged or shown. */
export interface PayerTransfer {
  readonly amountVnd: bigint;
  /** Of the bank. PayOS often leaves it empty and gives only the name. */
  readonly bankId?: string;
  readonly bankName?: string;
  readonly accountNumber?: string;
  readonly accountName?: string;
}
