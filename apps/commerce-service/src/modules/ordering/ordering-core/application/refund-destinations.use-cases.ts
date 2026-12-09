import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  parseVerifiedActor,
  requireCustomerIdentity,
  requireUserActor,
} from '@app/common';
import type {
  CreateRefundRequestMessage,
  CreateRefundResponse,
  ListRefundDestinationsRequest,
  ListRefundDestinationsResponse,
} from '@app/contracts';
import {
  accountLast4,
  chooseDestination,
  resolvePayer,
  summarizeDestinations,
  type BankDirectoryEntry,
  type DestinationCandidate,
  type DestinationChoice,
} from '../domain/refund-destination';
import { CreateRefundRequestUseCase } from './payment-query-and-refund.use-cases';
import { PAYOS_GATEWAY, type PayosGateway } from './payos.gateway';
import { PAYOUT_GATEWAY, type PayoutGateway } from './payout.gateway';
import { BANK_DIRECTORY, type BankDirectory } from './refund-destination.ports';
import {
  REFUND_PAYOUT_REPOSITORY,
  type DestinationSourcePayment,
  type PayoutRefund,
  type RefundPayoutRepository,
  type RefundScope,
} from './refund-payout.repository';
import {
  ORDERING_REPOSITORY,
  type OrderingRepository,
} from './ordering.repository';

export type ResolvedCandidate = DestinationCandidate & {
  readonly source: DestinationSourcePayment;
};

const NOTE_MAX = 500;

function optionalId(value: string | undefined, label: string) {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  if (!isUUID(trimmed))
    throw new BadRequestException(`${label} must be a UUID`);
  return trimmed.toLowerCase();
}

/**
 * C3 (WP10): accounts a refund may be paid back to. Read from PayOS payment information each
 * time, never from a client; only the source payment id is ever chosen by a person.
 */
@Injectable()
export class RefundDestinationsUseCases {
  constructor(
    @Inject(REFUND_PAYOUT_REPOSITORY)
    private readonly repository: RefundPayoutRepository,
    @Inject(PAYOS_GATEWAY) private readonly payos: PayosGateway,
    @Inject(BANK_DIRECTORY) private readonly banks: BankDirectory,
    @Inject(PAYOUT_GATEWAY) private readonly payouts: PayoutGateway,
    @Inject(ORDERING_REPOSITORY) private readonly orders: OrderingRepository,
    private readonly refunds: CreateRefundRequestUseCase,
  ) {}

  /** Customer: own order only (signed-in or verified guest), unknown order is 404. */
  async listForCustomer(
    request: ListRefundDestinationsRequest,
  ): Promise<ListRefundDestinationsResponse> {
    const identity = requireCustomerIdentity(parseVerifiedActor(request.actor));
    const orderId = this.orderId(request.orderId);
    const order = await this.orders.findOrderById(orderId, identity);
    if (!order) throw new NotFoundException('Order not found');
    return this.list(orderId);
  }

  /** Store staff (ORDER_MANAGE_OPERATIONS at the Gateway). */
  async listForStaff(
    request: ListRefundDestinationsRequest,
  ): Promise<ListRefundDestinationsResponse> {
    requireUserActor(parseVerifiedActor(request.actor));
    const orderId = this.orderId(request.orderId);
    if (!(await this.repository.orderExists(orderId)))
      throw new NotFoundException('Order not found');
    return this.list(orderId);
  }

  /** Candidates of a scope with their payer, resolved from PayOS now. */
  async resolve(
    scope: RefundScope,
    banks?: readonly BankDirectoryEntry[],
  ): Promise<readonly ResolvedCandidate[]> {
    const sources = await this.repository.listSourcePayments(scope);
    if (!sources.length) return [];
    const directory = banks ?? (await this.banks.getBanks());
    const infos = await Promise.all(
      sources.map((source) =>
        directory
          ? this.payos
              .getPaymentInformation(source.providerOrderCode)
              .catch(() => null)
          : Promise.resolve(null),
      ),
    );
    return sources.map((source, index) => ({
      sourceTransactionId: source.transactionId,
      source,
      payer: directory
        ? resolvePayer(
            infos[index] ?? undefined,
            { orderCode: source.providerOrderCode, amount: source.amount },
            directory,
          )
        : { eligible: false, reason: 'BANK_DIRECTORY_UNAVAILABLE' },
    }));
  }

  /** Destination of a payout: the choice stored with the refund, or the only paying account. */
  async chooseForRefund(
    refund: PayoutRefund,
    banks: readonly BankDirectoryEntry[],
  ): Promise<DestinationChoice> {
    const candidates = await this.resolve(refund.scope, banks);
    return chooseDestination(
      candidates,
      refund.destination?.sourceTransactionId,
    );
  }

  /**
   * RequestOrderCancellation: the customer's choice must be a succeeded PayOS payment of the
   * order. Without a choice, payouts on and 2+ paying accounts: the choice is required.
   */
  async forCancellationRequest(
    orderId: string,
    refundDestinationTransactionId: string | undefined,
  ): Promise<string | undefined> {
    const chosen = optionalId(
      refundDestinationTransactionId,
      'Refund destination',
    );
    return this.validateChoice({ kind: 'ORDER', orderId }, chosen);
  }

  /**
   * Store staff refund (claim refund, adjustment): staff choose the destination with the
   * customer and note how the customer confirmed it. Same rules as a cancellation request.
   */
  async createStaffRefund(
    request: CreateRefundRequestMessage,
  ): Promise<CreateRefundResponse> {
    const chosen = optionalId(
      request.refundDestinationTransactionId,
      'Refund destination',
    );
    const note = request.refundDestinationNote?.trim();
    if (chosen && (!note || note.length > NOTE_MAX))
      throw new BadRequestException(
        'REFUND_DESTINATION_NOTE_REQUIRED: note how the customer confirmed the destination (max 500 characters)',
      );
    if (!chosen && !this.payouts.enabled) return this.refunds.execute(request);
    const original = isUUID(request.transactionId)
      ? await this.orders.findPaymentTransactionById(request.transactionId)
      : undefined;
    // Missing or non-order payment: the refund use case answers with its own error.
    if (!original?.orderId) return this.refunds.execute(request);
    await this.validateChoice(
      { kind: 'ORDER', orderId: original.orderId },
      chosen,
    );
    return this.refunds.execute(
      request,
      chosen
        ? { sourceTransactionId: chosen, confirmationNote: note! }
        : undefined,
    );
  }

  private async validateChoice(
    scope: RefundScope,
    chosen: string | undefined,
  ): Promise<string | undefined> {
    if (chosen) {
      const sources = await this.repository.listSourcePayments(scope);
      if (!sources.some((source) => source.transactionId === chosen))
        throw new BadRequestException(
          'REFUND_DESTINATION_INVALID: choose a succeeded PayOS payment of this order',
        );
      return chosen;
    }
    if (!this.payouts.enabled) return undefined;
    const sources = await this.repository.listSourcePayments(scope);
    if (sources.length < 2) return undefined;
    const summary = summarizeDestinations(await this.resolve(scope));
    if (summary.selectionRequired)
      throw new BadRequestException(
        'REFUND_DESTINATION_REQUIRED: the order was paid from several accounts; choose one',
      );
    return undefined;
  }

  private async list(orderId: string): Promise<ListRefundDestinationsResponse> {
    const scope: RefundScope = { kind: 'ORDER', orderId };
    const [candidates, ledger] = await Promise.all([
      this.resolve(scope),
      this.repository.readLedger(scope),
    ]);
    const summary = summarizeDestinations(candidates);
    return {
      orderId,
      destinations: candidates.map(({ source, payer }) => ({
        sourceTransactionId: source.transactionId,
        paymentStage: source.paymentStage,
        amount: source.amount,
        currency: source.currency,
        paidAt: source.completedAt?.toISOString(),
        ...(payer.eligible
          ? {
              eligible: true,
              bankBin: payer.bin,
              bankName: payer.bankName,
              accountLast4: accountLast4(payer.accountNumber),
              payerName: payer.accountName,
            }
          : { eligible: false, ineligibleReason: payer.reason }),
      })),
      selectionRequired: summary.selectionRequired,
      defaultSourceTransactionId: summary.defaultSourceTransactionId,
      collectedAmount: ledger.collected,
      refundedAmount: ledger.refunded,
      refundableAmount: Math.max(0, ledger.collected - ledger.refunded),
      currency: 'VND',
      automaticPayoutEnabled: this.payouts.enabled,
    };
  }

  private orderId(value: string) {
    if (!isUUID(value))
      throw new BadRequestException('Order id must be a UUID');
    return value.toLowerCase();
  }
}
