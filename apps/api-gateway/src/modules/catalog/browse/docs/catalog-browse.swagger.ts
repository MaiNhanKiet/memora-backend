import { applyDecorators, type Type } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  CatalogGemstoneDto,
  CatalogMaterialDto,
  CatalogRingSizeDto,
  CatalogTemplateDetailDto,
  CatalogTemplateDto,
  CatalogVariantDto,
} from '../../shared/dto/catalog.response.dto';
import { ConfigurationCheckDto } from '../dto/configuration-check.response.dto';

function ApiCatalogRoute(
  summary: string,
  description: string,
  type: Type<unknown>,
  list: { isArray?: boolean; paginated?: boolean } = {},
) {
  return applyDecorators(
    ApiOperation({ summary, description: `Public. ${description}` }),
    ApiSuccessResponse({ type, ...list }),
    ApiServiceUnavailableResponse(),
  );
}

export function ApiListTemplatesDocs() {
  return applyDecorators(
    ApiCatalogRoute(
      '[CATAL-001] Rings on sale',
      'Newest first. A ring that is sold out stays in the list with `inStock: false`. The filters keep the rings with a variant of that material and size.',
      CatalogTemplateDto,
      { isArray: true, paginated: true },
    ),
    ApiBadRequestResponse({ description: 'A filter is not valid' }),
  );
}

export function ApiGetTemplateDocs() {
  return applyDecorators(
    ApiCatalogRoute(
      '[CATAL-002] One ring with everything the configurator needs',
      'Files, geometry and stone rules, and the materials, sizes and gemstones to choose from. The variants have their own route.',
      CatalogTemplateDetailDto,
    ),
    ApiNotFoundResponse({
      description: '`TEMPLATE_NOT_FOUND`: unknown or not on sale',
    }),
  );
}

export function ApiListVariantsDocs() {
  return applyDecorators(
    ApiCatalogRoute(
      '[CATAL-003] Variants of a ring on sale',
      'By material, then size. Only active variants with an active material and size.',
      CatalogVariantDto,
      { isArray: true, paginated: true },
    ),
    ApiNotFoundResponse({
      description: '`TEMPLATE_NOT_FOUND`: unknown or not on sale',
    }),
  );
}

export function ApiListMaterialsDocs() {
  return ApiCatalogRoute(
    '[CATAL-004] Materials',
    'Not paged.',
    CatalogMaterialDto,
    { isArray: true },
  );
}

export function ApiListRingSizesDocs() {
  return ApiCatalogRoute(
    '[CATAL-005] Ring sizes',
    'By diameter, not paged.',
    CatalogRingSizeDto,
    { isArray: true },
  );
}

export function ApiListGemstonesDocs() {
  return ApiCatalogRoute(
    '[CATAL-006] Gemstones',
    'One item is one SKU, not one stone. Only active ones of an active type.',
    CatalogGemstoneDto,
    { isArray: true, paginated: true },
  );
}

export function ApiValidateConfigurationDocs() {
  return applyDecorators(
    ApiCatalogRoute(
      '[CATAL-007] Check a choice before it is ordered',
      'Always 200: the reasons are the answer. Codes: `VARIANT_NOT_AVAILABLE`, `VARIANT_CUSTOM_ONLY`, `STONE_GROUP_UNKNOWN`, `STONE_QUANTITY_INVALID`, `GEMSTONE_NOT_AVAILABLE`, `GEMSTONE_TYPE_NOT_ALLOWED`, `GEMSTONE_SHAPE_NOT_ALLOWED`, `GEMSTONE_SIZE_NOT_ALLOWED`, `STONE_PAIR_BLOCKED`, `ENGRAVING_ZONE_UNKNOWN`, `ENGRAVING_TYPE_NOT_ALLOWED`, `ENGRAVING_ZONE_REPEATED`. The number of stones is the number of slots of the variant.',
      ConfigurationCheckDto,
    ),
    ApiBadRequestResponse({ description: 'The body has another shape' }),
  );
}
