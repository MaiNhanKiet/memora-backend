import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  ORDERING_REPOSITORY,
  type OrderingPaymentTransactionRecord,
  type OrderingRepository,
} from './ordering.repository';
import { payosLookupEvidence } from './payos-payment-evidence';
import { PAYOS_GATEWAY, type PayosGateway } from './payos.gateway';

@Injectable()
export class CloseSupersededOrderPaymentsUseCase {
  private readonly logger = new Logger(
    CloseSupersededOrderPaymentsUseCase.name,
  );

  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly repository: OrderingRepository,
    @Inject(PAYOS_GATEWAY)
    private readonly payos: PayosGateway,
  ) {}

  afterQuoteChange(orderId: string): void {
    void this.execute(orderId).catch((error: unknown) => {
      const kind = error instanceof Error ? error.name : 'UnknownError';
      this.logger.warn(`PayOS cleanup deferred for order ${orderId} (${kind})`);
    });
  }

  async execute(orderId: string): Promise<void> {
    const payments =
      await this.repository.findSupersededOrderPaymentAttempts(orderId);
    for (const payment of payments) {
      await this.reconcile(payment);
    }
  }

  private async reconcile(
    payment: OrderingPaymentTransactionRecord,
  ): Promise<void> {
    const orderCode = Number(payment.providerOrderCode);
    if (!Number.isSafeInteger(orderCode) || orderCode <= 0) return;

    let evidence = payosLookupEvidence(
      payment,
      await this.payos.cancelPaymentLink(orderCode),
    );
    if (evidence.kind === 'UNRESOLVED') {
      evidence = payosLookupEvidence(
        payment,
        await this.payos.getPaymentInformation(orderCode),
      );
    }
    if (evidence.kind === 'UNPAID') {
      await this.repository.closeSupersededOrderPaymentAttempt(payment.id);
    } else if (evidence.kind === 'PAID') {
      await this.repository.markPaymentTransactionSucceeded({
        transactionId: payment.id,
        providerTransactionId: evidence.reference,
        providerReference: evidence.reference,
        completedAt: evidence.paidAt ?? new Date(),
      });
    }
  }
}
