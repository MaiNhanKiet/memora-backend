import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  PRODUCTION_SETUP_SERVICE_NAME,
  type GetProductionDashboardRequest,
  type GetProductionPackageRequest,
} from '@app/contracts';
import { OperationsInternalGrpcAuthGuard } from '../../../../grpc/operations-internal-grpc-auth.guard';
import { ProductionInsightsUseCases } from '../application/production-insights.use-cases';

@Controller()
@UseGuards(OperationsInternalGrpcAuthGuard)
export class ProductionInsightsGrpcController {
  constructor(private readonly insights: ProductionInsightsUseCases) {}

  @GrpcMethod(PRODUCTION_SETUP_SERVICE_NAME, 'GetProductionPackage')
  getProductionPackage(request: GetProductionPackageRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.insights.getPackage(request.packageId);
  }

  @GrpcMethod(PRODUCTION_SETUP_SERVICE_NAME, 'GetProductionDashboard')
  getProductionDashboard(request: GetProductionDashboardRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.insights.dashboard();
  }
}
