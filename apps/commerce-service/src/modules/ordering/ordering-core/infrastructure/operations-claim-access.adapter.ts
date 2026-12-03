import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { firstValueFrom, timeout } from 'rxjs';
import type { OutboundGrpcConnection } from '@app/common';
import {
  AFTER_SALES_CLAIMS_SERVICE_NAME,
  type AfterSalesClaimsServiceClient,
  type AuthorizeClaimQuoteAccessRequest,
  type GetReturnReceiptForRefundResponse,
} from '@app/contracts';
import { OPERATIONS_GRPC } from '../../../shared/operations-grpc/operations-grpc.module';
import type { OperationsClaimAccess } from '../application/operations-claim-access.port';

@Injectable()
export class GrpcOperationsClaimAccess implements OperationsClaimAccess {
  constructor(
    @Inject(OPERATIONS_GRPC)
    private readonly operations: OutboundGrpcConnection,
  ) {}

  async authorize(request: AuthorizeClaimQuoteAccessRequest): Promise<boolean> {
    const { service, metadata } = this.requestContext();
    try {
      const response = await firstValueFrom(
        service
          .authorizeClaimQuoteAccess(request, metadata)
          .pipe(timeout(2000)),
      );
      return response.allowed === true;
    } catch (cause: unknown) {
      throw new ServiceUnavailableException(
        'Claim access verification is unavailable',
        { cause },
      );
    }
  }

  async getReturnReceipt(
    claimId: string,
  ): Promise<GetReturnReceiptForRefundResponse> {
    const { service, metadata } = this.requestContext();
    try {
      const response = await firstValueFrom(
        service
          .getReturnReceiptForRefund({ claimId }, metadata)
          .pipe(timeout(2000)),
      );
      if (response.eligible !== true) return { eligible: false };
      if (
        ![response.orderId, response.ringItemId, response.receiptId].every(
          (id) => isUUID(id),
        )
      ) {
        throw new Error('Invalid return receipt response');
      }
      return response;
    } catch (cause: unknown) {
      throw new ServiceUnavailableException(
        'Return receipt verification is unavailable',
        { cause },
      );
    }
  }

  private requestContext() {
    if (!this.operations.isConfigured) {
      throw new ServiceUnavailableException(
        'After-sales verification is unavailable',
      );
    }
    const service = this.operations.service<AfterSalesClaimsServiceClient>(
      AFTER_SALES_CLAIMS_SERVICE_NAME,
    );
    return { service, metadata: this.operations.metadata() };
  }
}
