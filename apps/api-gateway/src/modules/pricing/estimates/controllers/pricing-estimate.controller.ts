import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '@app/common';
import { PricingGrpcClient } from '../../clients/pricing-grpc.client';
import { ApiEstimatePriceDocs } from '../docs/pricing-estimate.swagger';
import {
  EstimatePriceBodyDto,
  type PriceEstimateDto,
} from '../dto/price-estimate.dto';
import { toPriceEstimateDto } from '../mappers/price-estimate-http.mapper';

@ApiTags('commerce-pricing')
@Controller('pricing')
export class PricingEstimateController {
  constructor(private readonly pricing: PricingGrpcClient) {}

  @Public()
  @Post('estimates')
  @HttpCode(HttpStatus.OK)
  @ApiEstimatePriceDocs()
  async estimatePrice(
    @Body() { ringVariantId, stones, engravings }: EstimatePriceBodyDto,
  ): Promise<PriceEstimateDto> {
    return toPriceEstimateDto(
      await this.pricing.estimatePrice({ ringVariantId, stones, engravings }),
    );
  }
}
