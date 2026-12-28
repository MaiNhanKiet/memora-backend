import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { status as GrpcStatus } from '@grpc/grpc-js';
import type { Metadata } from '@grpc/grpc-js';
import { firstValueFrom, timeout, TimeoutError } from 'rxjs';
import type { OutboundGrpcConnection } from '@app/common';
import {
  COMMERCE_ORDERING_SERVICE_NAME,
  COMMERCE_RING_ITEM_REVIEW_SERVICE_NAME,
  RingItemReviewTransition,
  type CommerceOrderingServiceClient,
  type CommerceRingItemReviewServiceClient,
  type VerifiedActor,
} from '@app/contracts';
import { COMMERCE_GRPC } from '../../../../shared/commerce-grpc/commerce-grpc.module';
import {
  RING_ITEM_VERSION_PORT,
  type RingItemVersionPort,
  type CreateVersionFromCurrentInput,
  type CreateVersionFromCurrentResult,
  type RingItemVersionRef,
  type VersionTransitionInput,
} from '../ring-item-version.port';
import {
  COMMERCE_RPC_TIMEOUT_MS,
  COMMERCE_UNAVAILABLE,
} from './commerce-order-personalization-context.adapter';

export const VERSION_STATUS_CONFLICT = 'VERSION_STATUS_CONFLICT';

/**
 * Real RingItemVersionPort: Commerce `OrderingService.ListRingItemVersions` (caller's actor
 * forwarded) and `RingItemReviewService.ApplyRingItemReviewTransition` and `OrderingService.CreateRingItemVersionFromCurrent`, all with the Commerce internal secret.
 */
@Injectable()
export class CommerceRingItemVersionAdapter
  implements RingItemVersionPort, OnModuleInit
{
  private readonly logger = new Logger(CommerceRingItemVersionAdapter.name);
  private ordering!: CommerceOrderingServiceClient;
  private review!: CommerceRingItemReviewServiceClient;

  constructor(
    @Inject(COMMERCE_GRPC) private readonly commerce: OutboundGrpcConnection,
  ) {}

  onModuleInit(): void {
    this.ordering = this.commerce.service<CommerceOrderingServiceClient>(
      COMMERCE_ORDERING_SERVICE_NAME,
    );
    this.review = this.commerce.service<CommerceRingItemReviewServiceClient>(
      COMMERCE_RING_ITEM_REVIEW_SERVICE_NAME,
    );
  }

  async listVersions(
    actor: VerifiedActor,
    orderId: string,
    ringItemId: string,
  ): Promise<readonly RingItemVersionRef[] | undefined> {
    try {
      const response = await firstValueFrom(
        this.ordering
          .listRingItemVersions({ actor, orderId, ringItemId }, this.metadata())
          .pipe(timeout(COMMERCE_RPC_TIMEOUT_MS)),
      );
      return (response.versions ?? []).map((version) => ({
        id: version.id,
        status: version.status,
        templateVariantId: version.templateVariantId ?? '',
      }));
    } catch (error: unknown) {
      if (readGrpcCode(error) === GrpcStatus.NOT_FOUND) {
        return undefined;
      }
      throw this.unavailable('list versions', error);
    }
  }

  async transition(
    input: VersionTransitionInput,
  ): Promise<{ readonly status: string }> {
    try {
      const response = await firstValueFrom(
        this.review
          .applyRingItemReviewTransition(
            {
              orderId: input.orderId,
              ringItemId: input.ringItemId,
              ringItemVersionId: input.ringItemVersionId,
              transition: RingItemReviewTransition[input.transition],
            },
            this.metadata(),
          )
          .pipe(timeout(COMMERCE_RPC_TIMEOUT_MS)),
      );
      return { status: response.status };
    } catch (error: unknown) {
      const code = readGrpcCode(error);
      if (
        code === GrpcStatus.FAILED_PRECONDITION ||
        code === GrpcStatus.ABORTED ||
        code === GrpcStatus.ALREADY_EXISTS ||
        code === GrpcStatus.NOT_FOUND
      ) {
        throw new ConflictException(VERSION_STATUS_CONFLICT);
      }
      throw this.unavailable('transition version', error);
    }
  }

  async createVersionFromCurrent(
    input: CreateVersionFromCurrentInput,
  ): Promise<CreateVersionFromCurrentResult> {
    try {
      const response = await firstValueFrom(
        this.ordering
          .createRingItemVersionFromCurrent(
            {
              ringItemId: input.ringItemId,
              baseVersionId: input.baseVersionId,
              changeReason: input.changeReason,
              createdByUserId: input.createdByUserId,
              ...(input.revisionKind === undefined
                ? {}
                : { revisionKind: input.revisionKind }),
            },
            this.metadata(),
          )
          .pipe(timeout(COMMERCE_RPC_TIMEOUT_MS)),
      );
      return { kind: 'CREATED', versionId: response.ringItemVersionId };
    } catch (error: unknown) {
      const code = readGrpcCode(error);
      if (
        code === GrpcStatus.FAILED_PRECONDITION ||
        code === GrpcStatus.NOT_FOUND
      ) {
        return { kind: 'STALE' };
      }
      throw this.unavailable('create version from current', error);
    }
  }

  private metadata(): Metadata {
    return this.commerce.metadata();
  }

  private unavailable(
    action: string,
    error: unknown,
  ): ServiceUnavailableException {
    this.logger.warn(
      `Commerce ${action} failed: ${error instanceof TimeoutError ? 'timeout' : String(readGrpcCode(error) ?? 'unknown')}`,
    );
    return new ServiceUnavailableException(COMMERCE_UNAVAILABLE);
  }
}

export const ringItemVersionProvider = {
  provide: RING_ITEM_VERSION_PORT,
  useExisting: CommerceRingItemVersionAdapter,
};

function readGrpcCode(error: unknown): number | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = error.code;
    return typeof code === 'number' ? code : undefined;
  }
  return undefined;
}
