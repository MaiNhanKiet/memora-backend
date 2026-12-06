import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  parseVerifiedActor,
  requireCustomerIdentity,
  requireUserActor,
} from '@app/common';
import {
  AFTER_SALES_CLAIMS_SERVICE_NAME,
  type EnsurePurchasedMaintenancePlanRequest,
  type GetClaimMaintenanceEligibilityRequest,
  type ListPurchasedMaintenancePlansRequest,
} from '@app/contracts';
import { OperationsInternalGrpcAuthGuard } from '../../../../grpc/operations-internal-grpc-auth.guard';
import { MaintenanceUseCases } from '../application/maintenance.use-cases';

@Controller()
@UseGuards(OperationsInternalGrpcAuthGuard)
export class MaintenanceGrpcController {
  constructor(private readonly maintenance: MaintenanceUseCases) {}

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'GetClaimMaintenanceEligibility')
  eligibility(request: GetClaimMaintenanceEligibilityRequest) {
    return this.maintenance.getClaimEligibility(
      request.claimId,
      requireCustomerIdentity(parseVerifiedActor(request.actor)),
      request.serviceCode,
    );
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'ListPurchasedMaintenancePlans')
  list(request: ListPurchasedMaintenancePlansRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.maintenance.list(request);
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'EnsurePurchasedMaintenancePlan')
  ensure(request: EnsurePurchasedMaintenancePlanRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.maintenance.ensureForRing(request.ringItemId);
  }
}
