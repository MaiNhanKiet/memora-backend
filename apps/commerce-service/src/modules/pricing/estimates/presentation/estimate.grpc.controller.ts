import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  PRICE_SERVICE_NAME,
  type PriceEstimate,
  type PriceEstimateRequest,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { EstimatePriceUseCase } from '../application/estimate-price.use-case';

/** Public: guests see prices, so the request has no actor. */
@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class EstimateGrpcController {
  constructor(private readonly estimate: EstimatePriceUseCase) {}

  @GrpcMethod(PRICE_SERVICE_NAME, 'EstimatePrice')
  estimatePrice(request: PriceEstimateRequest): Promise<PriceEstimate> {
    return this.estimate.execute(request);
  }
}
