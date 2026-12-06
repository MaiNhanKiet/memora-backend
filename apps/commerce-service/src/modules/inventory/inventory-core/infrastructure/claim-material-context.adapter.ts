import {
  ConflictException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  AFTER_SALES_CLAIMS_SERVICE_NAME,
  type AfterSalesClaimsServiceClient,
} from '@app/contracts';
import type { OutboundGrpcConnection } from '@app/common';
import { firstValueFrom, timeout } from 'rxjs';
import { OPERATIONS_GRPC } from '../../../shared/operations-grpc/operations-grpc.module';
import type { ClaimMaterialContext } from '../application/claim-material-context.port';

@Injectable()
export class GrpcClaimMaterialContext implements ClaimMaterialContext {
  constructor(
    @Inject(OPERATIONS_GRPC)
    private readonly operations: OutboundGrpcConnection,
  ) {}

  async verify(
    scope: Parameters<ClaimMaterialContext['verify']>[0],
    preparing: boolean,
  ) {
    const context = await this.getClaim(scope.claimId);
    if (
      context.claimId !== scope.claimId ||
      context.orderId !== scope.orderId ||
      context.ringItemId !== scope.ringItemId ||
      context.decisionEventId !== scope.attemptId ||
      context.decisionCode !== 'REMAKE_APPROVED' ||
      context.status !== 'RESOLUTION_IN_PROGRESS' ||
      context.holder !== (preparing ? 'STORE' : 'JEWELER') ||
      (preparing &&
        context.certifiedStoneDecisions?.length &&
        context.certifiedInspectionEventId !== context.custodyId) ||
      (scope.ringItemVersionId !== undefined &&
        context.ringItemVersionId !== scope.ringItemVersionId)
    )
      throw new ConflictException(
        'Claim is not eligible for material allocation or consumption',
      );
    return context;
  }

  async verifyScrap(scope: Parameters<ClaimMaterialContext['verifyScrap']>[0]) {
    const context = await this.getClaim(scope.claimId);
    if (
      context.claimId !== scope.claimId ||
      context.orderId !== scope.orderId ||
      context.ringItemId !== scope.ringItemId ||
      context.ringItemVersionId !== scope.ringItemVersionId ||
      context.processingStatus !== 'SCRAP_AUTHORIZED' ||
      context.decisionCode !== 'SCRAP_APPROVED' ||
      context.holder !== 'STORE' ||
      context.scrapAttemptId !== scope.attemptId ||
      context.scrapQcResultId !== scope.qcResultId
    ) {
      throw new ConflictException(
        'The claim does not authorize this material write-off',
      );
    }
  }

  private async getClaim(claimId: string) {
    const service = this.operations.service<AfterSalesClaimsServiceClient>(
      AFTER_SALES_CLAIMS_SERVICE_NAME,
    );
    return firstValueFrom(
      service
        .getClaimExecutionContext(
          { claimId: claimId },
          this.operations.metadata(),
        )
        .pipe(timeout(2000)),
    ).catch((cause: unknown) => {
      throw new ServiceUnavailableException(
        'Claim material authorization is unavailable',
        { cause },
      );
    });
  }
}
