import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  PRICE_SERVICE_NAME,
  type PaginatedGrpcResult,
  type PriceItem,
  type PriceItemCreateRequest,
  type PriceItemListRequest,
  type PriceVersion,
  type PriceVersionCreateRequest,
  type PriceVersionListRequest,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { PriceListUseCases } from '../application/price-list.use-cases';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class PriceListGrpcController {
  constructor(private readonly prices: PriceListUseCases) {}

  @GrpcMethod(PRICE_SERVICE_NAME, 'ListPriceItems')
  listPriceItems(
    request: PriceItemListRequest,
  ): Promise<PaginatedGrpcResult<PriceItem>> {
    return this.prices.listItems(request);
  }

  @GrpcMethod(PRICE_SERVICE_NAME, 'CreatePriceItem')
  createPriceItem(request: PriceItemCreateRequest): Promise<PriceItem> {
    return this.prices.createItem(request);
  }

  @GrpcMethod(PRICE_SERVICE_NAME, 'ListPriceVersions')
  listPriceVersions(
    request: PriceVersionListRequest,
  ): Promise<PaginatedGrpcResult<PriceVersion>> {
    return this.prices.listVersions(request);
  }

  @GrpcMethod(PRICE_SERVICE_NAME, 'CreatePriceVersion')
  createPriceVersion(
    request: PriceVersionCreateRequest,
  ): Promise<PriceVersion> {
    return this.prices.changePrice(request);
  }
}
