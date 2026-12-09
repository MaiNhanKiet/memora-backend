export interface PayosCreatePaymentLinkParams {
  readonly orderCode: number;
  readonly amount: number;
  readonly description: string;
  readonly returnUrl: string;
  readonly cancelUrl: string;
  readonly expiredAt?: number;
  readonly items?: ReadonlyArray<{
    readonly name: string;
    readonly quantity: number;
    readonly price: number;
  }>;
}

export interface PayosPaymentLinkData {
  readonly bin: string;
  readonly accountNumber: string;
  readonly accountName: string;
  readonly amount: number;
  readonly description: string;
  readonly orderCode: number;
  readonly currency: string;
  readonly paymentLinkId: string;
  readonly status: string;
  readonly checkoutUrl: string;
  readonly qrCode: string;
}

export interface PayosWebhookData {
  readonly orderCode: number;
  readonly amount: number;
  readonly description: string;
  readonly accountNumber: string;
  readonly reference: string;
  readonly transactionDateTime: string;
  readonly currency: string;
  readonly paymentLinkId: string;
  readonly code: string;
  readonly desc: string;
}

export interface PayosWebhookPayload {
  readonly code: string;
  readonly desc: string;
  readonly success: boolean;
  readonly data: Record<string, unknown>;
  readonly signature: string;
}

export interface PayosPaymentInfo {
  readonly status: string;
  readonly amount: number;
  readonly amountPaid: number;
  readonly amountRemaining: number;
  readonly orderCode: number;
  readonly id: string;
  readonly transactions?: readonly {
    readonly reference: string;
    readonly amount: number;
    readonly transactionDateTime: string;
  }[];
}

/**
 * Outcome of a payment-link lookup. NOT_FOUND is only PayOS's definitive "payment link does not
 * exist" answer; every network error, timeout, non-JSON body or other code is UNAVAILABLE and
 * must be treated as an unknown state (never create a second link for it).
 */
export type PayosLookupResult =
  | { readonly outcome: 'FOUND'; readonly info: PayosPaymentInfo }
  | { readonly outcome: 'NOT_FOUND' }
  | { readonly outcome: 'UNAVAILABLE' };

export interface PayosGateway {
  generateOrderCode(): number;
  createPaymentLink(
    params: PayosCreatePaymentLinkParams,
  ): Promise<PayosPaymentLinkData>;
  verifyWebhookSignature(payload: PayosWebhookPayload): boolean;
  lookupPaymentLink(orderCode: number): Promise<PayosLookupResult>;
  /** FOUND info, or null when the lookup is NOT_FOUND or UNAVAILABLE (state unknown). */
  getPaymentInformation(orderCode: number): Promise<PayosPaymentInfo | null>;
  cancelPaymentLink(orderCode: number): Promise<PayosPaymentInfo | null>;
}

export const PAYOS_GATEWAY = Symbol('PAYOS_GATEWAY');
