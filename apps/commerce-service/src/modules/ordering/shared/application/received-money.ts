/** Money PayOS says it received. */
export interface ReceivedMoney {
  readonly requestCode: string;
  readonly amountVnd: bigint;
  readonly transactionCode?: string;
  readonly paidAt?: Date;
}

/** What the notices say about an order. */
export interface NoticedOrder {
  readonly orderId: string;
  readonly orderCode: string;
  readonly customerId: string;
  readonly isGuest: boolean;
}
