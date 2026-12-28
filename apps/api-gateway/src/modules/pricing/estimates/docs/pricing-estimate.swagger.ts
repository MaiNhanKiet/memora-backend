import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiOperation,
  ApiPreconditionFailedResponse,
  ApiServiceUnavailableResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { PriceEstimateDto } from '../dto/price-estimate.dto';

export function ApiEstimatePriceDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[PRICI-001] Price of one Preset ring',
      description:
        'Public. Material (weight × price per gram) + labor + stones + engravings, with the prices in effect now. Nothing is stored. Stock is not checked.',
    }),
    ApiSuccessResponse({ type: PriceEstimateDto }),
    ApiBadRequestResponse({ description: 'The body is not valid' }),
    ApiPreconditionFailedResponse({
      description:
        '`CONFIGURATION_INVALID`: `details` holds the same `{ code, message, field }` as `POST /catalog/configurations/validate`. `PRICE_NOT_CONFIGURED`: `details` holds `MATERIAL_PRICE_MISSING`, `LABOR_PRICE_MISSING`, `GEMSTONE_PRICE_MISSING` or `ENGRAVING_PRICE_MISSING` for each part without a price.',
    }),
    ApiServiceUnavailableResponse(),
  );
}
