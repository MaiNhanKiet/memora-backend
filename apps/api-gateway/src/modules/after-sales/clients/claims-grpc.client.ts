import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  AFTER_SALES_CLAIMS_SERVICE_NAME,
  type AddOwnClaimEvidenceRequest,
  type AfterSalesClaimsServiceClient,
  type ClaimActorRequest,
  type EnsurePurchasedMaintenancePlanRequest,
  type GetClaimMaintenanceEligibilityRequest,
  type ListPurchasedMaintenancePlansRequest,
  type ListClaimTriageQueueRequest,
  type ListOwnClaimsRequest,
  type SubmitOwnClaimRequest,
  type TriageClaimRequest,
} from '@app/contracts';
import { DomainGrpcClient } from '../../../common/grpc/domain-grpc';

export const AFTER_SALES_GRPC_CLIENT = 'AFTER_SALES_GRPC_CLIENT';

@Injectable()
export class ClaimsGrpcClient extends DomainGrpcClient implements OnModuleInit {
  private service!: AfterSalesClaimsServiceClient;

  constructor(
    config: ConfigService,
    @Inject(AFTER_SALES_GRPC_CLIENT) private readonly client: ClientGrpc,
  ) {
    super(config, 'apiGateway.operationsInternalGrpcSecret', {
      optional: true,
    });
  }

  onModuleInit(): void {
    this.service = this.client.getService<AfterSalesClaimsServiceClient>(
      AFTER_SALES_CLAIMS_SERVICE_NAME,
    );
  }

  submit(request: SubmitOwnClaimRequest) {
    return this.unary((metadata) =>
      this.service.submitOwnClaim(request, metadata),
    );
  }

  listOwn(request: ListOwnClaimsRequest) {
    return this.unary((metadata) =>
      this.service.listOwnClaims(request, metadata),
    );
  }

  getOwn(request: ClaimActorRequest) {
    return this.unary((metadata) =>
      this.service.getOwnClaim(request, metadata),
    );
  }

  addEvidence(request: AddOwnClaimEvidenceRequest) {
    return this.unary((metadata) =>
      this.service.addOwnClaimEvidence(request, metadata),
    );
  }

  listQueue(request: ListClaimTriageQueueRequest) {
    return this.unary((metadata) =>
      this.service.listClaimTriageQueue(request, metadata),
    );
  }

  maintenanceEligibility(request: GetClaimMaintenanceEligibilityRequest) {
    return this.unary((metadata) =>
      this.service.getClaimMaintenanceEligibility(request, metadata),
    );
  }

  listMaintenancePlans(request: ListPurchasedMaintenancePlansRequest) {
    return this.unary((metadata) =>
      this.service.listPurchasedMaintenancePlans(request, metadata),
    );
  }

  ensureMaintenancePlan(request: EnsurePurchasedMaintenancePlanRequest) {
    return this.unary((metadata) =>
      this.service.ensurePurchasedMaintenancePlan(request, metadata),
    );
  }

  triage(request: TriageClaimRequest) {
    return this.unary((metadata) =>
      this.service.triageClaim(request, metadata),
    );
  }
}
