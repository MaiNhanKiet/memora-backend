import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  PRODUCTION_SETUP_SERVICE_NAME,
  type ProductionSetupServiceClient,
  type GetProductionPackageRequest,
  type ListLaserProfilesRequest,
  type CreateLaserProfileRequest,
  type ApproveLaserProfileRequest,
  type CreateProductionRouteVersionRequest,
  type ListProductionRouteVersionsRequest,
  type GetProductionDashboardRequest,
  type ListJewelerSkillsRequest,
  type UpsertJewelerSkillRequest,
} from '@app/contracts';
import { DomainGrpcClient } from '../../../common/grpc/domain-grpc';
import { PRODUCTION_GRPC_CLIENT } from './final-qc-grpc.client';

@Injectable()
export class ProductionSetupGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private service!: ProductionSetupServiceClient;

  constructor(
    config: ConfigService,
    @Inject(PRODUCTION_GRPC_CLIENT) private readonly client: ClientGrpc,
  ) {
    super(config, 'apiGateway.operationsInternalGrpcSecret', {
      optional: true,
    });
  }

  onModuleInit() {
    this.service = this.client.getService<ProductionSetupServiceClient>(
      PRODUCTION_SETUP_SERVICE_NAME,
    );
  }

  getProductionPackage(request: GetProductionPackageRequest) {
    return this.unary((metadata) =>
      this.service.getProductionPackage(request, metadata),
    );
  }

  listLaserProfiles(request: ListLaserProfilesRequest) {
    return this.unary((metadata) =>
      this.service.listLaserProfiles(request, metadata),
    );
  }

  createLaserProfile(request: CreateLaserProfileRequest) {
    return this.unary((metadata) =>
      this.service.createLaserProfile(request, metadata),
    );
  }

  approveLaserProfile(request: ApproveLaserProfileRequest) {
    return this.unary((metadata) =>
      this.service.approveLaserProfile(request, metadata),
    );
  }

  createProductionRouteVersion(request: CreateProductionRouteVersionRequest) {
    return this.unary((metadata) =>
      this.service.createProductionRouteVersion(request, metadata),
    );
  }

  listProductionRouteVersions(request: ListProductionRouteVersionsRequest) {
    return this.unary((metadata) =>
      this.service.listProductionRouteVersions(request, metadata),
    );
  }

  getProductionDashboard(request: GetProductionDashboardRequest) {
    return this.unary((metadata) =>
      this.service.getProductionDashboard(request, metadata),
    );
  }

  listJewelerSkills(request: ListJewelerSkillsRequest) {
    return this.unary((metadata) =>
      this.service.listJewelerSkills(request, metadata),
    );
  }

  upsertJewelerSkill(request: UpsertJewelerSkillRequest) {
    return this.unary((metadata) =>
      this.service.upsertJewelerSkill(request, metadata),
    );
  }
}
