import {
  ConflictException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { status as GrpcStatus } from '@grpc/grpc-js';
import { isUUID } from 'class-validator';
import { firstValueFrom, timeout } from 'rxjs';
import type { OutboundGrpcConnection } from '@app/common';
import {
  COMMERCE_ORDERING_SERVICE_NAME,
  FULFILLMENT_SERVICE_NAME,
  type ActivateMemoryAfterHandoverRequest,
  type CommerceOrderingServiceClient,
  type FulfillmentServiceClient,
  type VerifiedActor,
} from '@app/contracts';
import { COMMERCE_GRPC } from '../../../shared/commerce-grpc/commerce-grpc.module';
import { OPERATIONS_GRPC } from '../../../shared/operations-grpc/operations-grpc.module';
import type { MemoryActivationEligibility } from '../application/memory-activation-eligibility.port';

// Two sequential lookups leave time for local work before the Gateway's 5-second timeout.
const ACTIVATION_RPC_TIMEOUT_MS = 2000;

@Injectable()
export class GrpcMemoryActivationEligibility implements MemoryActivationEligibility {
  constructor(
    @Inject(OPERATIONS_GRPC)
    private readonly operations: OutboundGrpcConnection,
    @Inject(COMMERCE_GRPC) private readonly commerce: OutboundGrpcConnection,
  ) {}

  async getHandoverOwner(
    request: ActivateMemoryAfterHandoverRequest,
  ): Promise<string | undefined> {
    if (!this.operations.isConfigured || !this.commerce.isConfigured) {
      throw new ServiceUnavailableException(
        'Memory activation checks are unavailable',
      );
    }
    const fulfillment = this.operations.service<FulfillmentServiceClient>(
      FULFILLMENT_SERVICE_NAME,
    );
    const ordering = this.commerce.service<CommerceOrderingServiceClient>(
      COMMERCE_ORDERING_SERVICE_NAME,
    );
    const [proof, order] = await Promise.all([
      firstValueFrom(
        fulfillment
          .getFullOrderHandoverForRingItem(
            { ringItemId: request.ringItemId },
            this.operations.metadata(),
          )
          .pipe(timeout(ACTIVATION_RPC_TIMEOUT_MS)),
      ),
      firstValueFrom(
        ordering
          .getPickupOrderContext(
            { orderId: request.orderId },
            this.commerce.metadata(),
          )
          .pipe(timeout(ACTIVATION_RPC_TIMEOUT_MS)),
      ),
    ]).catch((cause: unknown) => {
      throw new ServiceUnavailableException(
        'Handover or order verification is unavailable',
        { cause },
      );
    });
    const ring = order.items?.find(
      (item) => item.ringItemId === request.ringItemId,
    );
    if (
      !proof.completed ||
      proof.orderId !== request.orderId ||
      proof.handoverId !== request.handoverId ||
      !['SALE_PICKUP', 'SALE_DELIVERY'].includes(proof.handoverType ?? '') ||
      order.orderId !== request.orderId ||
      order.status !== 'COMPLETED' ||
      !order.finalPaymentSatisfied ||
      !order.invoiceIssued ||
      !ring ||
      !proof.items?.some(
        (item) =>
          item.ringItemId === ring.ringItemId &&
          item.ringItemVersionId === ring.ringItemVersionId,
      )
    ) {
      throw new ConflictException(
        'Memory requires the matching completed sale handover',
      );
    }
    return ring.memoryEligible === true ? order.ownerIdentityId : undefined;
  }

  async getHandoverCompletion(
    ringItemId: string,
  ): Promise<{ completed: boolean; completedAt?: Date }> {
    if (!this.operations.isConfigured) {
      throw new ServiceUnavailableException(
        'Memory activation checks are unavailable',
      );
    }
    const proof = await firstValueFrom(
      this.operations
        .service<FulfillmentServiceClient>(FULFILLMENT_SERVICE_NAME)
        .getFullOrderHandoverForRingItem(
          { ringItemId },
          this.operations.metadata(),
        )
        .pipe(timeout(ACTIVATION_RPC_TIMEOUT_MS)),
    );
    const completedAt =
      proof.completedAt === undefined ? undefined : new Date(proof.completedAt);
    return {
      completed: proof.completed === true,
      completedAt:
        completedAt && Number.isFinite(completedAt.getTime())
          ? completedAt
          : undefined,
    };
  }

  async isEligible(ringItemId: string, actor: VerifiedActor): Promise<boolean> {
    if (!this.operations.isConfigured || !this.commerce.isConfigured) {
      throw new ServiceUnavailableException(
        'Memory activation checks are unavailable',
      );
    }

    let orderId: string;
    try {
      const fulfillment = this.operations.service<FulfillmentServiceClient>(
        FULFILLMENT_SERVICE_NAME,
      );
      const proof = await firstValueFrom(
        fulfillment
          .getFullOrderHandoverForRingItem(
            { ringItemId },
            this.operations.metadata(),
          )
          .pipe(timeout(ACTIVATION_RPC_TIMEOUT_MS)),
      );
      if (proof.completed === false) return false;
      if (
        proof.completed !== true ||
        !proof.orderId ||
        !isUUID(proof.orderId)
      ) {
        throw new Error('Invalid handover proof response');
      }
      orderId = proof.orderId;
    } catch (error: unknown) {
      throw new ServiceUnavailableException(
        'Handover verification is unavailable',
        { cause: error },
      );
    }

    try {
      const ordering = this.commerce.service<CommerceOrderingServiceClient>(
        COMMERCE_ORDERING_SERVICE_NAME,
      );
      const order = await firstValueFrom(
        ordering
          .getOrderById({ orderId, actor }, this.commerce.metadata())
          .pipe(timeout(ACTIVATION_RPC_TIMEOUT_MS)),
      );
      const item = order.items?.find(({ id }) => id === ringItemId);
      return (
        order.id === orderId &&
        order.status === 'COMPLETED' &&
        order.finalPaymentSatisfied === true &&
        item?.memoryEnabled === true &&
        (item.personalizationPackage === 'FINGERPRINT' ||
          item.personalizationPackage === 'SOUNDWAVE')
      );
    } catch (error: unknown) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === GrpcStatus.NOT_FOUND
      ) {
        return false;
      }
      throw new ServiceUnavailableException(
        'Order verification is unavailable',
        { cause: error },
      );
    }
  }
}
