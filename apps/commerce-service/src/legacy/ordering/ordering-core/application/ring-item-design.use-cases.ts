import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  ConfirmRingItemDesignRequest,
  ConfirmRingItemDesignResponse,
  DiscardRingItemDesignDraftRequest,
  OpenRingItemDesignDraftRequest,
  RingItemVersionStatusResponse,
} from '@app/contracts';
import { CloseSupersededOrderPaymentsUseCase } from './close-superseded-order-payments.use-case';
import {
  ORDERING_REPOSITORY,
  type OrderingRepository,
} from './ordering.repository';
import {
  resolveOrderingActorId,
  validateOrderingActor,
} from './ordering.validation';
import {
  RING_ITEM_VERSION_REPOSITORY,
  type RingItemVersionRepository,
} from './ring-item-version.repository';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DESIGN_PACKAGES: readonly string[] = ['FINGERPRINT', 'SOUNDWAVE'];
const DRAFT_CHANGE_REASON = 'DESIGN_REVISION';

function requireIds(orderId: string, ringItemId: string, expected: string) {
  if (![orderId, ringItemId, expected].every((id) => UUID.test(id ?? ''))) {
    throw new NotFoundException('Ring item not found or access denied');
  }
}

/** V1/V2: customer opens a revision draft of a FINGERPRINT / SOUNDWAVE ring item. */
@Injectable()
export class OpenRingItemDesignDraftUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly orders: OrderingRepository,
    @Inject(RING_ITEM_VERSION_REPOSITORY)
    private readonly versions: RingItemVersionRepository,
    private readonly closeSupersededPayments: CloseSupersededOrderPaymentsUseCase,
  ) {}

  async execute(
    request: OpenRingItemDesignDraftRequest,
  ): Promise<RingItemVersionStatusResponse> {
    const actor = validateOrderingActor(request.actor);
    const { actorId, guestSessionId } = resolveOrderingActorId(actor);
    requireIds(request.orderId, request.ringItemId, request.expectedVersionId);
    const orderId = request.orderId.toLowerCase();
    const ringItemId = request.ringItemId.toLowerCase();

    const current = await this.orders.findCurrentRingItemVersion(
      orderId,
      ringItemId,
      actorId,
      guestSessionId,
    );
    if (!current) {
      throw new NotFoundException(
        'Ring item current version not found or access denied',
      );
    }
    if (request.expectedVersionId.toLowerCase() !== current.id) {
      throw new ConflictException(`VERSION_CHANGED:${current.id}`);
    }
    if (!DESIGN_PACKAGES.includes(current.personalizationPackage)) {
      throw new ConflictException('DESIGN_EDIT_NOT_ALLOWED');
    }

    const outcome = await this.versions.createFromCurrent({
      ringItemId,
      baseVersionId: current.id,
      changeReason: DRAFT_CHANGE_REASON,
      ...(actor.kind === 'GUEST_SESSION'
        ? {}
        : { createdByCustomerIdentityId: actor.customerIdentityId }),
    });
    switch (outcome.kind) {
      case 'NOT_FOUND':
        throw new NotFoundException('RING_ITEM_VERSION_NOT_FOUND');
      case 'NOT_CURRENT':
        throw new ConflictException('VERSION_CHANGED');
      case 'IN_REVIEW':
        throw new ConflictException('DESIGN_IN_REVIEW');
      case 'DRAFT_OPEN':
        throw new ConflictException('DESIGN_DRAFT_OPEN');
      case 'QUOTA_USED':
        throw new ConflictException('DESIGN_EDIT_QUOTA_USED');
      case 'NOT_ALLOWED':
        throw new ConflictException('DESIGN_EDIT_NOT_ALLOWED');
      default:
        this.closeSupersededPayments.afterQuoteChange(outcome.orderId);
        return {
          ringItemId: outcome.ringItemId,
          ringItemVersionId: outcome.versionId,
          versionNo: outcome.versionNo,
          status: outcome.status,
          previousStatus: outcome.previousStatus,
          changed: outcome.kind === 'CREATED',
          parentVersionId: outcome.parentVersionId,
        };
    }
  }
}

/** V1/V2: customer drops an unsubmitted revision draft; the parent becomes current again. */
@Injectable()
export class DiscardRingItemDesignDraftUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly orders: OrderingRepository,
    @Inject(RING_ITEM_VERSION_REPOSITORY)
    private readonly versions: RingItemVersionRepository,
    private readonly closeSupersededPayments: CloseSupersededOrderPaymentsUseCase,
  ) {}

  async execute(
    request: DiscardRingItemDesignDraftRequest,
  ): Promise<RingItemVersionStatusResponse> {
    const actor = validateOrderingActor(request.actor);
    const { actorId, guestSessionId } = resolveOrderingActorId(actor);
    requireIds(
      request.orderId,
      request.ringItemId,
      request.expectedDraftVersionId,
    );
    const orderId = request.orderId.toLowerCase();
    const ringItemId = request.ringItemId.toLowerCase();

    const current = await this.orders.findCurrentRingItemVersion(
      orderId,
      ringItemId,
      actorId,
      guestSessionId,
    );
    if (!current) {
      throw new NotFoundException(
        'Ring item current version not found or access denied',
      );
    }
    if (request.expectedDraftVersionId.toLowerCase() !== current.id) {
      throw new ConflictException(`VERSION_CHANGED:${current.id}`);
    }

    const outcome = await this.versions.discardDraft({
      ringItemId,
      draftVersionId: current.id,
    });
    switch (outcome.kind) {
      case 'NOT_FOUND':
        throw new NotFoundException('RING_ITEM_VERSION_NOT_FOUND');
      case 'NOT_CURRENT':
        throw new ConflictException(
          `VERSION_CHANGED:${outcome.currentVersionId}`,
        );
      case 'DRAFT_NOT_FOUND':
        throw new ConflictException('DESIGN_DRAFT_NOT_FOUND');
      default:
        this.closeSupersededPayments.afterQuoteChange(outcome.orderId);
        return {
          ringItemId: outcome.ringItemId,
          ringItemVersionId: outcome.draftVersionId,
          versionNo: outcome.draftVersionNo,
          status: 'DISCARDED',
          previousStatus: outcome.previousStatus,
          changed: true,
          // The version that is current again.
          parentVersionId: outcome.restoredVersionId,
        };
    }
  }
}

/** V1/V2: customer confirms an approved design so it can enter the Final Quote. */
@Injectable()
export class ConfirmRingItemDesignUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly orders: OrderingRepository,
    @Inject(RING_ITEM_VERSION_REPOSITORY)
    private readonly versions: RingItemVersionRepository,
  ) {}

  async execute(
    request: ConfirmRingItemDesignRequest,
  ): Promise<ConfirmRingItemDesignResponse> {
    const actor = validateOrderingActor(request.actor);
    const { actorId, guestSessionId } = resolveOrderingActorId(actor);
    requireIds(request.orderId, request.ringItemId, request.expectedVersionId);
    const orderId = request.orderId.toLowerCase();
    const ringItemId = request.ringItemId.toLowerCase();

    const current = await this.orders.findCurrentRingItemVersion(
      orderId,
      ringItemId,
      actorId,
      guestSessionId,
    );
    if (!current) {
      throw new NotFoundException(
        'Ring item current version not found or access denied',
      );
    }
    if (request.expectedVersionId.toLowerCase() !== current.id) {
      throw new ConflictException(`VERSION_CHANGED:${current.id}`);
    }
    if (!DESIGN_PACKAGES.includes(current.personalizationPackage)) {
      throw new ConflictException('DESIGN_NOT_APPROVED');
    }

    const outcome = await this.versions.confirmDesign({
      ringItemId,
      versionId: current.id,
    });
    switch (outcome.kind) {
      case 'NOT_FOUND':
        throw new NotFoundException('RING_ITEM_VERSION_NOT_FOUND');
      case 'NOT_CURRENT':
        throw new ConflictException(
          `VERSION_CHANGED:${outcome.currentVersionId}`,
        );
      case 'NOT_APPROVED':
        throw new ConflictException('DESIGN_NOT_APPROVED');
      default:
        return {
          ringItemId: outcome.ringItemId,
          ringItemVersionId: outcome.versionId,
          confirmedAt: outcome.confirmedAt.toISOString(),
          changed: outcome.kind === 'CONFIRMED',
        };
    }
  }
}
