import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import { status as GrpcStatus } from '@grpc/grpc-js';
import type { Metadata } from '@grpc/grpc-js';
import { firstValueFrom, timeout, TimeoutError } from 'rxjs';
import { INTERNAL_GRPC_AUTH_METADATA_KEY } from '@app/common';
import {
  COMMERCE_ORDERING_SERVICE_NAME,
  COMMERCE_RING_ITEM_REVIEW_SERVICE_NAME,
  RingItemReviewTransition,
  type CommerceOrderingServiceClient,
  type CommerceRingItemReviewServiceClient,
  type VerifiedActor,
} from '@app/contracts';
import { createOutgoingGrpcMetadata } from '@app/logger';
import {
  RING_ITEM_VERSION_PORT,
  type RingItemVersionPort,
  type RingItemVersionRef,
  type VersionTransitionInput,
} from '../ring-item-version.port';
import {
  COMMERCE_ORDERING_GRPC_CLIENT,
  COMMERCE_RPC_TIMEOUT_MS,
  COMMERCE_UNAVAILABLE,
} from './commerce-order-personalization-context.adapter';

export const VERSION_STATUS_CONFLICT = 'VERSION_STATUS_CONFLICT';

/**
 * Real RingItemVersionPort: Commerce `OrderingService.ListRingItemVersions` (caller's actor
 * forwarded) and `RingItemReviewService.ApplyRingItemReviewTransition`, both with the Commerce internal secret.
 */
@Injectable()
export class CommerceRingItemVersionAdapter
  implements RingItemVersionPort, OnModuleInit
{
  private readonly logger = new Logger(CommerceRingItemVersionAdapter.name);
  private ordering!: CommerceOrderingServiceClient;
  private review!: CommerceRingItemReviewServiceClient;
  private readonly internalSecret: string;

  constructor(
    @Inject(COMMERCE_ORDERING_GRPC_CLIENT) private readonly client: ClientGrpc,
    configService: ConfigService,
  ) {
    this.internalSecret = configService.getOrThrow<string>(
      'operations.commerceInternalGrpcSecret',
    );
  }

  onModuleInit(): void {
    this.ordering = this.client.getService<CommerceOrderingServiceClient>(
      COMMERCE_ORDERING_SERVICE_NAME,
    );
    this.review = this.client.getService<CommerceRingItemReviewServiceClient>(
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

  private metadata(): Metadata {
    const metadata = createOutgoingGrpcMetadata();
    metadata.set(INTERNAL_GRPC_AUTH_METADATA_KEY, this.internalSecret);
    return metadata;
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
