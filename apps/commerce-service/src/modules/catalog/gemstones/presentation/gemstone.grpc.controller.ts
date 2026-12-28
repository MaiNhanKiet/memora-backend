import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  CATALOG_ADMIN_SERVICE_NAME,
  CATALOG_BROWSE_SERVICE_NAME,
  type CatalogGemstone,
  type CatalogGemstoneCreateRequest,
  type CatalogGemstoneListRequest,
  type CatalogGemstoneUpdateRequest,
  type PaginatedGrpcResult,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { GemstoneUseCases } from '../application/gemstone.use-cases';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class GemstoneGrpcController {
  constructor(private readonly gemstones: GemstoneUseCases) {}

  @GrpcMethod(CATALOG_BROWSE_SERVICE_NAME, 'ListGemstones')
  listGemstones(
    request: CatalogGemstoneListRequest,
  ): Promise<PaginatedGrpcResult<CatalogGemstone>> {
    return this.gemstones.list(request, 'PUBLIC');
  }

  @GrpcMethod(CATALOG_ADMIN_SERVICE_NAME, 'ListGemstones')
  listAllGemstones(
    request: CatalogGemstoneListRequest,
  ): Promise<PaginatedGrpcResult<CatalogGemstone>> {
    return this.gemstones.list(request, 'ADMIN');
  }

  @GrpcMethod(CATALOG_ADMIN_SERVICE_NAME, 'CreateGemstone')
  createGemstone(
    request: CatalogGemstoneCreateRequest,
  ): Promise<CatalogGemstone> {
    return this.gemstones.create(request);
  }

  @GrpcMethod(CATALOG_ADMIN_SERVICE_NAME, 'UpdateGemstone')
  updateGemstone(
    request: CatalogGemstoneUpdateRequest,
  ): Promise<CatalogGemstone> {
    return this.gemstones.update(request);
  }
}
