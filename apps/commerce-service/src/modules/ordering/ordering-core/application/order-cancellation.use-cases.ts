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
  RequestOrderCancellationRequest,
} from '@app/contracts';
import {
  OPERATIONS_CANCELLATION_CONTROL,
  ORDER_CANCELLATION_REPOSITORY,
  type CancellationDecision,
  type OperationsCancellationControl,
  type OrderCancellationRepository,
} from './order-cancellation.repository';
import {
  ORDERING_REPOSITORY,
  type OrderingRepository,
} from './ordering.repository';

@Injectable()
export class OrderCancellationUseCases {
  private readonly logger = new Logger(OrderCancellationUseCases.name);

  constructor(
    @Inject(ORDER_CANCELLATION_REPOSITORY)
    private readonly repository: OrderCancellationRepository,
    @Inject(OPERATIONS_CANCELLATION_CONTROL)
    private readonly operations: OperationsCancellationControl,
    @Inject(ORDERING_REPOSITORY) private readonly orders: OrderingRepository,
  ) {}

  async request({
    actor,
    orderId,
    reason: rawReason,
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
    const snapshot = await this.operations.snapshot(normalizedId);
    return this.repository.saveRequest(
      normalizedId,
      customerIdentityId,
      reason,
      snapshot,
    );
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
    const pending = await this.repository.begin(input);
    if ('done' in pending) return pending.done;

    let proof: CancellationProductionSnapshot;
    try {
      proof = await this.operations.stop(
        input.orderId,
        input.requestId,
        pending.finalConfirmationId,
      );
    } catch (cause: unknown) {
      this.logger.warn(
        'Order cancellation is awaiting Operations confirmation',
        { orderId: input.orderId, requestId: input.requestId },
      );
      throw cause;
    }
    if (proof.handoverAlreadyRecorded) {
      await this.repository.releaseDecision(input);
      throw new ConflictException('Order has already been handed over');
    }
    return this.repository.finish(input, proof);
  }
}
