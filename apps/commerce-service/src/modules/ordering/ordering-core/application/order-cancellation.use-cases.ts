import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  parseVerifiedActor,
  requireCustomerIdentity,
  requireUserActor,
} from '@app/common';
import type {
  CancellationProductionSnapshot,
  DecideOrderCancellationRequest,
  CancelUnclaimedOrderRequest,
  GetOrderCancellationRequest,
  OrderCancellationSummary,
  RequestOrderCancellationRequest,
  ResumeOrderCancellationRequest,
} from '@app/contracts';
import {
  CUSTOMER_NOTIFIER,
  type CustomerNotifier,
} from './customer-notifier.port';
import {
  OPERATIONS_CANCELLATION_CONTROL,
  ORDER_CANCELLATION_REPOSITORY,
  type CancellationDecision,
  type OperationsCancellationControl,
  type OrderCancellationRepository,
  type PendingCancellation,
} from './order-cancellation.repository';
import { isFinalPaymentSatisfied } from './ordering-state';
import { CANCELLATION_PRODUCTION_LOCKED } from '../domain/pre-lock-cancellation';
import {
  ORDERING_REPOSITORY,
  type OrderingRepository,
} from './ordering.repository';
import { RefundDestinationsUseCases } from './refund-destinations.use-cases';

@Injectable()
export class OrderCancellationUseCases {
  private readonly logger = new Logger(OrderCancellationUseCases.name);

  constructor(
    @Inject(ORDER_CANCELLATION_REPOSITORY)
    private readonly repository: OrderCancellationRepository,
    @Inject(OPERATIONS_CANCELLATION_CONTROL)
    private readonly operations: OperationsCancellationControl,
    @Inject(ORDERING_REPOSITORY) private readonly orders: OrderingRepository,
    private readonly refundDestinations: RefundDestinationsUseCases,
    @Inject(CUSTOMER_NOTIFIER) private readonly notifier: CustomerNotifier,
  ) {}

  async request({
    actor,
    orderId,
    reason: rawReason,
    refundDestinationTransactionId,
  }: RequestOrderCancellationRequest) {
    const customerIdentityId = requireCustomerIdentity(
      parseVerifiedActor(actor),
    );
    const reason = rawReason?.trim();
    if (!isUUID(orderId) || !reason || reason.length > 1000)
      throw new BadRequestException(
        'An order ID and cancellation reason are required',
      );
    const normalizedId = orderId.toLowerCase();
    const order = await this.orders.findOrderById(
      normalizedId,
      customerIdentityId,
    );
    if (!order) throw new NotFoundException('Order not found');
    // C3: where the refund goes, chosen by the customer (required with 2+ paying accounts).
    const refundDestination =
      await this.refundDestinations.forCancellationRequest(
        normalizedId,
        refundDestinationTransactionId,
      );
    // C2: an FP/SW order may also be cancelled after P1 and before its Production Lock, so a
    // missing lock is answered with a pre-lock snapshot; the repository decides the branch.
    const snapshot = await this.operations.snapshot(normalizedId, true);
    return this.repository.saveRequest(
      normalizedId,
      customerIdentityId,
      reason,
      snapshot,
      undefined,
      refundDestination,
    );
  }

  /**
   * Manager cancels an unclaimed, not fully paid order on the customer's behalf (MF03 5.1). The
   * request is created for the order owner with the Unclaimed Case request id, then approved
   * through the same path as `decide`, so credit, deduction (not above the paid credit),
   * refund, releases and Operations controls are identical. A repeat with the same request id
   * resumes or returns the stored result.
   */
  async cancelUnclaimed(request: CancelUnclaimedOrderRequest) {
    const { userId } = requireUserActor(parseVerifiedActor(request.actor));
    const { orderId, requestId } = request;
    const reason = request.reason?.trim();
    const approvedCost = request.approvedCost ?? 0;
    const costEvidence = request.costEvidence?.trim() || undefined;
    if (
      !isUUID(orderId) ||
      !isUUID(requestId) ||
      !reason ||
      reason.length > 1000 ||
      !Number.isSafeInteger(approvedCost) ||
      approvedCost < 0 ||
      (approvedCost > 0 && !costEvidence) ||
      (costEvidence?.length ?? 0) > 1000
    )
      throw new BadRequestException(
        'Invalid unclaimed order cancellation or cost evidence',
      );
    const normalizedOrderId = orderId.toLowerCase();
    const normalizedRequestId = requestId.toLowerCase();
    const { ownerCustomerIdentityId, requestExists } =
      await this.repository.findUnclaimedContext(
        normalizedOrderId,
        normalizedRequestId,
      );
    if (!requestExists) {
      const order = await this.orders.findOrderById(
        normalizedOrderId,
        ownerCustomerIdentityId,
      );
      if (!order) throw new NotFoundException('Order not found');
      const payments = await this.orders.findOrderPayments(order.id);
      if (isFinalPaymentSatisfied(order, payments))
        throw new ConflictException('ORDER_FULLY_PAID');
      const snapshot = await this.operations.snapshot(normalizedOrderId);
      await this.repository.saveRequest(
        normalizedOrderId,
        ownerCustomerIdentityId,
        reason,
        snapshot,
        normalizedRequestId,
      );
    }
    return this.applyDecision({
      orderId: normalizedOrderId,
      requestId: normalizedRequestId,
      managerId: userId,
      decision: 'APPROVE',
      reason,
      approvedCost,
      costEvidence,
    });
  }

  async decide(request: DecideOrderCancellationRequest) {
    const { userId } = requireUserActor(parseVerifiedActor(request.actor));
    const { orderId, requestId, decision, approvedCost } = request;
    const reason = request.reason?.trim();
    const costEvidence = request.costEvidence?.trim() || undefined;
    if (
      !isUUID(orderId) ||
      !isUUID(requestId) ||
      !reason ||
      reason.length > 1000 ||
      (decision !== 'APPROVE' && decision !== 'REJECT') ||
      (decision === 'APPROVE' &&
        (approvedCost === undefined ||
          !Number.isSafeInteger(approvedCost) ||
          approvedCost < 0 ||
          (approvedCost > 0 && !costEvidence))) ||
      (costEvidence?.length ?? 0) > 1000
    )
      throw new BadRequestException(
        'Invalid cancellation decision or cost evidence',
      );
    const input: CancellationDecision = {
      orderId: orderId.toLowerCase(),
      requestId: requestId.toLowerCase(),
      managerId: userId,
      decision,
      reason,
      approvedCost: decision === 'APPROVE' ? approvedCost : undefined,
      costEvidence: decision === 'APPROVE' ? costEvidence : undefined,
    };
    return this.applyDecision(input);
  }

  /**
   * MF02-CANCEL01: a Manager continues an approved request stuck in PROCESSING (Operations stop
   * or finish failed) with its stored decision; the original approver, reason and cost are kept
   * and the resuming Manager is recorded in the request history. Other statuses: 409
   * CANCELLATION_NOT_RESUMABLE.
   */
  async resume(request: ResumeOrderCancellationRequest) {
    const { userId } = requireUserActor(parseVerifiedActor(request.actor));
    const { orderId, requestId } = request;
    if (!isUUID(orderId) || !isUUID(requestId))
      throw new BadRequestException('Invalid order or request id');
    const pending = await this.repository.beginResume(
      orderId.toLowerCase(),
      requestId.toLowerCase(),
      userId,
    );
    return this.notifyDecided(
      pending.input.orderId,
      await this.continueDecision(pending),
    );
  }

  private async applyDecision(input: CancellationDecision) {
    const pending = await this.repository.begin(input);
    const summary =
      'done' in pending ? pending.done : await this.continueDecision(pending);
    return this.notifyDecided(input.orderId, summary);
  }

  /**
   * After the committed decision: REJECTED (begin) or approved, CANCELLED / REFUND_PENDING
   * (finish). A replay returns the same summary and sends the same event id (no duplicate).
   */
  private notifyDecided(orderId: string, summary: OrderCancellationSummary) {
    const type =
      summary.status === 'REJECTED'
        ? 'ORDER_CANCELLATION_REJECTED'
        : summary.status === 'CANCELLED' || summary.status === 'REFUND_PENDING'
          ? 'ORDER_CANCELLATION_APPROVED'
          : undefined;
    if (type !== undefined) {
      void this.notifier.notify({
        type,
        eventId: `${type}:${summary.requestId}`,
        subject: { kind: 'ORDER', orderId },
      });
    }
    return summary;
  }

  private async continueDecision(pending: PendingCancellation) {
    // Continue with the stored decision: a takeover by another Manager keeps the approver.
    const stored = pending.input;

    let proof: CancellationProductionSnapshot;
    try {
      proof = await this.operations.stop(
        stored.orderId,
        stored.requestId,
        pending.finalConfirmationId,
        pending.preLock,
      );
    } catch (cause: unknown) {
      this.logger.warn(
        'Order cancellation is awaiting Operations confirmation',
        { orderId: stored.orderId, requestId: stored.requestId },
      );
      await this.repository.recordFailure(
        stored,
        cause instanceof Error ? cause.message : 'Operations stop failed',
      );
      throw cause;
    }
    if (proof.handoverAlreadyRecorded) {
      await this.repository.releaseDecision(
        stored,
        'HANDOVER_ALREADY_RECORDED',
      );
      throw new ConflictException('Order has already been handed over');
    }
    if (pending.preLock && proof.preLock !== true) {
      // C2: the Production Lock was created before Operations could stop the order. Nothing
      // changed in Operations; the request goes back to REQUESTED so a Manager can reject it.
      await this.repository.releaseDecision(stored, 'PRODUCTION_LOCKED');
      throw new ConflictException(CANCELLATION_PRODUCTION_LOCKED);
    }
    try {
      return await this.repository.finish(stored, proof);
    } catch (cause: unknown) {
      await this.repository.recordFailure(
        stored,
        cause instanceof Error ? cause.message : 'Cancellation finish failed',
      );
      throw cause;
    }
  }

  /** G07: staff read of one cancellation request. */
  async read(request: GetOrderCancellationRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    if (!isUUID(request.orderId) || !isUUID(request.requestId))
      throw new BadRequestException('Invalid order or request id');
    return this.repository.read(
      request.orderId.toLowerCase(),
      request.requestId.toLowerCase(),
    );
  }
}
