import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  ConfirmFinalQuoteRequest,
  ConfirmFinalQuoteResponse,
  CreateFinalQuoteRequest,
  FullQuoteDetail,
  PreviewFinalQuoteRequest,
  PreviewFinalQuoteResponse,
  PublishFinalQuoteRequest,
  RejectFinalQuoteRequest,
  RejectFinalQuoteResponse,
  UpdateFinalQuoteRequest,
} from '@app/contracts';
import { parseRequestId } from '../../../shared/idempotency/request-id';
import {
  CUSTOMER_NOTIFIER,
  type CustomerNotifier,
} from './customer-notifier.port';
import { mapQuoteToDetail } from './ordering.mapper';
import { ProductionAuthorizationUseCases } from './production-authorization.use-cases';
import {
  ORDERING_REPOSITORY,
  type OrderingDetailRecord,
  type OrderingQuoteRecord,
  type OrderingRepository,
} from './ordering.repository';
import {
  resolveOrderingActorId,
  validateOrderingActor,
} from './ordering.validation';

async function loadActiveIssuedQuote(
  repository: OrderingRepository,
  orderId: string,
  actorId: string,
  requestedQuoteId: string | undefined,
  action: 'confirm' | 'reject',
): Promise<{
  readonly order: OrderingDetailRecord;
  readonly quote: OrderingQuoteRecord;
}> {
  const order = await repository.findOrderById(orderId, actorId);
  if (!order) {
    throw new NotFoundException(`Order ${orderId} not found`);
  }

  if (action === 'confirm' && requestedQuoteId !== order.currentQuoteId) {
    throw new ConflictException(
      'This quote is no longer the active final quote',
    );
  }
  const targetQuoteId = requestedQuoteId || order.currentQuoteId;
  if (!targetQuoteId) {
    throw new BadRequestException(
      `Order does not have an active quote to ${action}`,
    );
  }

  const quote = await repository.findQuoteById(orderId, targetQuoteId);
  if (!quote) {
    throw new NotFoundException(`Quote ${targetQuoteId} not found`);
  }

  if (
    quote.status !== 'ISSUED' &&
    !(
      action === 'confirm' &&
      quote.status === 'ACCEPTED' &&
      order.currentQuoteId === quote.id &&
      order.ringItems.length > 0 &&
      order.ringItems.every((item) => item.personalizationPackage === 'NONE')
    )
  ) {
    const suffix =
      action === 'confirm'
        ? 'Only ISSUED quotes are eligible.'
        : 'Only ISSUED quotes can be rejected.';
    throw new BadRequestException(
      `Quote in status '${quote.status}' cannot be ${action}ed. ${suffix}`,
    );
  }

  return { order, quote };
}

@Injectable()
export class CreateFinalQuoteUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly repository: OrderingRepository,
  ) {}

  async execute(request: CreateFinalQuoteRequest): Promise<FullQuoteDetail> {
    const order = await this.repository.findAdminOrderById(request.orderId);
    if (!order) {
      throw new NotFoundException(`Order ${request.orderId} not found`);
    }

    if (!request.items || request.items.length === 0) {
      throw new BadRequestException(
        'Final quote must contain at least one line item',
      );
    }

    const quote = await this.repository.createFinalQuote({
      ...request,
      requestId: parseRequestId(request.requestId),
    });
    if (!quote) {
      throw new NotFoundException('Failed to create quote: order not found');
    }

    return mapQuoteToDetail(quote);
  }
}

@Injectable()
export class PreviewFinalQuoteUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly repository: OrderingRepository,
  ) {}

  /** Read-only. A not-ready order fails with the same errors as CreateFinalQuote. */
  async execute(
    request: PreviewFinalQuoteRequest,
  ): Promise<PreviewFinalQuoteResponse> {
    const order = await this.repository.findAdminOrderById(request.orderId);
    if (!order) {
      throw new NotFoundException(`Order ${request.orderId} not found`);
    }
    const preview = await this.repository.previewFinalQuote(order.id);
    if (!preview) {
      throw new NotFoundException(`Order ${request.orderId} not found`);
    }
    return preview;
  }
}

@Injectable()
export class UpdateFinalQuoteUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly repository: OrderingRepository,
  ) {}

  async execute(request: UpdateFinalQuoteRequest): Promise<FullQuoteDetail> {
    const existing = await this.repository.findQuoteById(
      request.orderId,
      request.quoteId,
    );
    if (!existing) {
      throw new NotFoundException(
        `Quote ${request.quoteId} not found for order ${request.orderId}`,
      );
    }

    if (existing.status !== 'DRAFT') {
      throw new BadRequestException(
        `Quote in status '${existing.status}' cannot be modified. Only DRAFT quotes can be edited.`,
      );
    }

    if (existing.quoteType !== 'FINAL') {
      throw new BadRequestException(
        `Quote type '${existing.quoteType}' cannot be modified through this endpoint. Only FINAL quotes are editable.`,
      );
    }

    const updated = await this.repository.updateFinalQuote(request);
    return mapQuoteToDetail(updated);
  }
}

@Injectable()
export class PublishFinalQuoteUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly repository: OrderingRepository,
    @Inject(CUSTOMER_NOTIFIER)
    private readonly notifier: CustomerNotifier,
  ) {}

  async execute(request: PublishFinalQuoteRequest): Promise<FullQuoteDetail> {
    const existing = await this.repository.findQuoteById(
      request.orderId,
      request.quoteId,
    );
    if (!existing) {
      throw new NotFoundException(
        `Quote ${request.quoteId} not found for order ${request.orderId}`,
      );
    }

    if (existing.status !== 'DRAFT') {
      throw new BadRequestException(
        `Cannot publish quote in status '${existing.status}'. Expected 'DRAFT'.`,
      );
    }

    const published = await this.repository.publishFinalQuote(
      request.orderId,
      request.quoteId,
      request.expectedRevision || undefined,
    );
    // After commit: DRAFT -> ISSUED, order AWAITING_FINAL_CONFIRMATION. Only this Manager path;
    // the All-NONE create-order flow issues and confirms in one step (nothing to confirm).
    void this.notifier.notify({
      type: 'FINAL_QUOTE_READY',
      eventId: `FINAL_QUOTE_READY:${published.id}`,
      subject: { kind: 'ORDER', orderId: request.orderId.toLowerCase() },
    });
    return mapQuoteToDetail(published);
  }
}

@Injectable()
export class ConfirmFinalQuoteUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly repository: OrderingRepository,
    private readonly productionAuthorization: ProductionAuthorizationUseCases,
  ) {}

  async execute(
    request: ConfirmFinalQuoteRequest,
  ): Promise<ConfirmFinalQuoteResponse> {
    const actor = validateOrderingActor(request.actor);
    if (actor.kind === 'GUEST_SESSION') {
      throw new ForbiddenException(
        'Verify your email before confirming a final quote',
      );
    }
    if (!request.quoteId) {
      throw new BadRequestException('The final quote to confirm is required');
    }

    const { order, quote } = await loadActiveIssuedQuote(
      this.repository,
      request.orderId,
      actor.customerIdentityId,
      request.quoteId,
      'confirm',
    );
    if (
      actor.kind === 'VERIFIED_GUEST' &&
      order.ringItems.some((item) => item.personalizationPackage !== 'NONE')
    ) {
      throw new ForbiddenException(
        'Please sign in to confirm an order with personalized rings',
      );
    }

    // MF02-BR06: a Final Quote has no date expiry; validUntil is informational only.

    const confirmation = await this.repository.confirmFinalQuote(
      request.orderId,
      quote.id,
      actor.customerIdentityId,
    );
    const nextOrderStatus =
      await this.productionAuthorization.afterConfirmation(
        confirmation.orderId,
        confirmation.id,
        confirmation.nextOrderStatus,
      );

    return {
      confirmationId: confirmation.id,
      orderId: confirmation.orderId,
      quoteId: confirmation.quoteId,
      status: confirmation.status,
      confirmedAt: confirmation.confirmedAt.toISOString(),
      nextOrderStatus,
      items: [...confirmation.items],
    };
  }
}

@Injectable()
export class RejectFinalQuoteUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly repository: OrderingRepository,
  ) {}

  async execute(
    request: RejectFinalQuoteRequest,
  ): Promise<RejectFinalQuoteResponse> {
    const actor = validateOrderingActor(request.actor);
    if (actor.kind === 'GUEST_SESSION') {
      throw new ForbiddenException(
        'Verify your email before rejecting a final quote',
      );
    }
    const { actorId } = resolveOrderingActorId(actor);

    const { quote } = await loadActiveIssuedQuote(
      this.repository,
      request.orderId,
      actorId,
      request.quoteId,
      'reject',
    );

    if (!request.reason || request.reason.trim().length === 0) {
      throw new BadRequestException('A reason for rejection is required');
    }

    const updatedOrderStatus = await this.repository.rejectFinalQuote(
      request.orderId,
      quote.id,
      request.reason,
      actorId,
    );

    return {
      orderId: request.orderId,
      quoteId: quote.id,
      status: 'REJECTED',
      reason: request.reason,
      updatedOrderStatus,
    };
  }
}
