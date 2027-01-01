import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  DESIGN_SERVICE_NAME,
  type CustomRingEstimate,
  type CustomRingEstimateRequest,
  type Design,
  type DesignCreateRequest,
  type DesignDeleteResponse,
  type DesignListRequest,
  type DesignRequest,
  type DesignUpdateRequest,
  type PaginatedGrpcResult,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { DesignUseCases } from '../application/design.use-cases';
import { EstimateUseCase } from '../application/estimate.use-case';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class DesignGrpcController {
  constructor(
    private readonly designs: DesignUseCases,
    private readonly estimates: EstimateUseCase,
  ) {}

  @GrpcMethod(DESIGN_SERVICE_NAME, 'ListDesigns')
  listDesigns(
    request: DesignListRequest,
  ): Promise<PaginatedGrpcResult<Design>> {
    return this.designs.list(request);
  }

  @GrpcMethod(DESIGN_SERVICE_NAME, 'CreateDesign')
  createDesign(request: DesignCreateRequest): Promise<Design> {
    return this.designs.create(request);
  }

  @GrpcMethod(DESIGN_SERVICE_NAME, 'GetDesign')
  getDesign(request: DesignRequest): Promise<Design> {
    return this.designs.get(request);
  }

  @GrpcMethod(DESIGN_SERVICE_NAME, 'UpdateDesign')
  updateDesign(request: DesignUpdateRequest): Promise<Design> {
    return this.designs.update(request);
  }

  @GrpcMethod(DESIGN_SERVICE_NAME, 'DeleteDesign')
  async deleteDesign(request: DesignRequest): Promise<DesignDeleteResponse> {
    await this.designs.delete(request);
    return {};
  }

  @GrpcMethod(DESIGN_SERVICE_NAME, 'EstimateCustomRing')
  estimateCustomRing(
    request: CustomRingEstimateRequest,
  ): Promise<CustomRingEstimate> {
    return this.estimates.estimate(request);
  }
}
