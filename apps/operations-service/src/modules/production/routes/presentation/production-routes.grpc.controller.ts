import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  PRODUCTION_SETUP_SERVICE_NAME,
  type CreateProductionRouteVersionRequest,
  type ListProductionRouteVersionsRequest,
} from '@app/contracts';
import { OperationsInternalGrpcAuthGuard } from '../../../../grpc/operations-internal-grpc-auth.guard';
import { ProductionRouteUseCases } from '../application/production-route.use-cases';

/** PRODU-009. The Gateway enforces PRODUCTION_PLAN; this checks a verified user. */
@Controller()
@UseGuards(OperationsInternalGrpcAuthGuard)
export class ProductionRoutesGrpcController {
  constructor(private readonly routes: ProductionRouteUseCases) {}

  @GrpcMethod(PRODUCTION_SETUP_SERVICE_NAME, 'CreateProductionRouteVersion')
  createProductionRouteVersion(request: CreateProductionRouteVersionRequest) {
    return this.routes.createVersion(
      request,
      requireUserActor(parseVerifiedActor(request.actor)).userId,
    );
  }

  @GrpcMethod(PRODUCTION_SETUP_SERVICE_NAME, 'ListProductionRouteVersions')
  listProductionRouteVersions(request: ListProductionRouteVersionsRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.routes.listActiveVersions(request);
  }
}
