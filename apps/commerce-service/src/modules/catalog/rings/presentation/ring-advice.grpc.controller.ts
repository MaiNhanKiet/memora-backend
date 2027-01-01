import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  CATALOG_ADVICE_SERVICE_NAME,
  type CatalogAdviceServiceGrpcController,
  type CatalogRingChoices,
  type CatalogRingSearchRequest,
  type CatalogRingSearchResponse,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { RingAdviceQueries } from '../application/ring-advice.queries';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class RingAdviceGrpcController implements CatalogAdviceServiceGrpcController {
  constructor(private readonly advice: RingAdviceQueries) {}

  @GrpcMethod(CATALOG_ADVICE_SERVICE_NAME, 'GetRingChoices')
  getRingChoices(): Promise<CatalogRingChoices> {
    return this.advice.choices();
  }

  @GrpcMethod(CATALOG_ADVICE_SERVICE_NAME, 'SearchRings')
  searchRings(
    request: CatalogRingSearchRequest,
  ): Promise<CatalogRingSearchResponse> {
    return this.advice.search(request);
  }
}
