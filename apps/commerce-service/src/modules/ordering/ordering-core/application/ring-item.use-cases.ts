import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { parseVerifiedActor, requireCustomerActor } from '@app/common';
import { isUUID } from 'class-validator';
import type {
  GetMemoryContentEligibilityRequest,
  GetRingItemDetailsRequest,
  GetRingItemDetailsResponse,
  ListRingItemVersionsRequest,
  ListRingItemVersionsResponse,
  UpdateCurrentRingItemVersionRequest,
  UpdateCurrentRingItemVersionResponse,
} from '@app/contracts';
import { mapRingItemDetail, mapRingItemVersion } from './ordering.mapper';
import { computeRingItemVersionRevision } from './ring-item-version-revision';
import {
  OPERATIONS_ORDER_PROOFS,
  type OperationsOrderProofs,
} from './order-handover.use-cases';
import {
  ORDERING_REPOSITORY,
  type OrderingRepository,
} from './ordering.repository';
import {
  resolveOrderingActorId,
  validateOrderingActor,
} from './ordering.validation';

@Injectable()
export class GetRingItemDetailsUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly repository: OrderingRepository,
    @Inject(OPERATIONS_ORDER_PROOFS)
    private readonly proofs: OperationsOrderProofs,
  ) {}

  async execute(
    request: GetRingItemDetailsRequest,
  ): Promise<GetRingItemDetailsResponse> {
    const actor = validateOrderingActor(request.actor);
    const { actorId, guestSessionId } = resolveOrderingActorId(actor);

    const item = await this.repository.findRingItemWithDetails(
      request.orderId,
      request.ringItemId,
      actorId,
      guestSessionId,
    );
    if (!item) {
      throw new NotFoundException(
        'Ring item not found in this order or access denied',
      );
    }

    const detail = mapRingItemDetail(item);
    if (!item.replacementProofConfirmationId) return detail;
    const proof = await this.proofs.getFinalQc({
      orderId: item.orderId,
      finalConfirmationId: item.replacementProofConfirmationId,
    });
    const checked = proof.items?.find(
      (entry) =>
        entry.ringItemId === item.id &&
        entry.ringItemVersionId === item.currentVersionId,
    );
    if (!proof.ready || !checked?.replacementCertificates?.length)
      throw new ServiceUnavailableException(
        'Replacement certificate proof is unavailable',
      );
    return {
      ...detail,
      replacementCertificates: checked.replacementCertificates,
    };
  }

  async getMemoryContentEligibility(
    request: GetMemoryContentEligibilityRequest,
  ) {
    const actor = requireCustomerActor(parseVerifiedActor(request.actor));
    if (!isUUID(request.ringItemId))
      throw new BadRequestException('Invalid ring item ID');
    return {
      eligible: await this.repository.qualifiesForMemoryContents(
        request.ringItemId.toLowerCase(),
        actor.customerIdentityId,
      ),
    };
  }
}

@Injectable()
export class ListRingItemVersionsUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly repository: OrderingRepository,
  ) {}

  async execute(
    request: ListRingItemVersionsRequest,
  ): Promise<ListRingItemVersionsResponse> {
    const actor = validateOrderingActor(request.actor);
    const { actorId, guestSessionId } = resolveOrderingActorId(actor);

    const versions = await this.repository.listRingItemVersions(
      request.orderId,
      request.ringItemId,
      actorId,
      guestSessionId,
    );
    if (!versions) {
      throw new NotFoundException(
        'Order or ring item not found or access denied',
      );
    }

    return {
      ringItemId: request.ringItemId,
      orderId: request.orderId,
      versions: versions.map((v) => mapRingItemVersion(v)),
    };
  }
}

@Injectable()
export class UpdateCurrentRingItemVersionUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly repository: OrderingRepository,
  ) {}

  async execute(
    request: UpdateCurrentRingItemVersionRequest,
  ): Promise<UpdateCurrentRingItemVersionResponse> {
    const actor = validateOrderingActor(request.actor);
    const { actorId, guestSessionId } = resolveOrderingActorId(actor);

    const currentVersion = await this.repository.findCurrentRingItemVersion(
      request.orderId,
      request.ringItemId,
      actorId,
      guestSessionId,
    );
    if (!currentVersion) {
      throw new NotFoundException(
        'Ring item current version not found or access denied',
      );
    }

    if (
      request.expectedVersionId &&
      request.expectedVersionId.toLowerCase() !== currentVersion.id
    ) {
      throw new ConflictException(`VERSION_CHANGED:${currentVersion.id}`);
    }

    if (currentVersion.status !== 'DRAFT') {
      throw new BadRequestException(
        `Cannot modify ring item version in status '${currentVersion.status}'. Only DRAFT versions can be updated.`,
      );
    }

    if (request.expectedRevision) {
      const currentRevision = computeRingItemVersionRevision(currentVersion);
      if (request.expectedRevision.toLowerCase() !== currentRevision) {
        throw new ConflictException(
          `VERSION_CONTENT_CHANGED:${currentRevision}`,
        );
      }
    }

    // The write below only matches while this version is still the current DRAFT one.
    const updated = await this.repository.updateCurrentRingItemVersion(
      currentVersion.id,
      {
        targetSize: request.targetSize,
        changeReason: request.changeReason,
        memoryEnabled: request.memoryEnabled,
      },
      request.expectedRevision ? currentVersion : undefined,
    );

    return {
      ringItemId: request.ringItemId,
      versionId: updated.id,
      versionNo: updated.versionNo,
      status: updated.status,
      targetSize: updated.targetSize,
      changeReason: updated.changeReason,
      updatedAt: updated.createdAt.toISOString(),
      revision: computeRingItemVersionRevision(updated),
    };
  }
}
