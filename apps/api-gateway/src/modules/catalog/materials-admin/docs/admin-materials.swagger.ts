import { applyDecorators } from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiPreconditionFailedResponse,
} from '@nestjs/swagger';
import { ApiAdminCatalogRoute } from '../../shared/docs/admin-catalog-route';
import {
  AdminCatalogGemstoneDto,
  AdminCatalogGemstoneTypeDto,
  AdminCatalogMaterialDto,
} from '../../shared/dto/admin-catalog.response.dto';

const INVALID =
  'The body has another shape, or `CATALOG_DATA_INVALID` with every wrong field in `details`';
const INVALID_CHANGE = `${INVALID}. \`NOTHING_TO_CHANGE\`: no field was sent.`;
const HIDES =
  'Switching it off hides what depends on it from new choices; the variants and orders stay as they are.';

const usableFile = () =>
  ApiPreconditionFailedResponse({
    description:
      '`ASSET_NOT_USABLE`: the file is missing, private, not uploaded or not a GLB',
  });

export function ApiListAdminMaterialsDocs() {
  return ApiAdminCatalogRoute(
    '[CATAL-012] All materials',
    'By code, also the ones that are switched off. Not paged.',
    { type: AdminCatalogMaterialDto, isArray: true },
  );
}

export function ApiCreateMaterialDocs() {
  return applyDecorators(
    ApiAdminCatalogRoute(
      '[CATAL-013] Create a material',
      'Its price per gram is set with the pricing routes.',
      { type: AdminCatalogMaterialDto, status: 201 },
      INVALID,
    ),
    ApiConflictResponse({ description: '`MATERIAL_CODE_EXISTS`' }),
  );
}

export function ApiUpdateMaterialDocs() {
  return applyDecorators(
    ApiAdminCatalogRoute(
      '[CATAL-014] Change a material',
      HIDES,
      { type: AdminCatalogMaterialDto },
      INVALID_CHANGE,
    ),
    ApiNotFoundResponse({ description: '`MATERIAL_NOT_FOUND`' }),
    ApiConflictResponse({ description: '`MATERIAL_CHANGED`: read it again' }),
  );
}

export function ApiListAdminGemstonesDocs() {
  return ApiAdminCatalogRoute(
    '[CATAL-017] All gemstones',
    'By type, then SKU, also the ones that are switched off.',
    { type: AdminCatalogGemstoneDto, isArray: true, paginated: true },
  );
}

export function ApiCreateGemstoneDocs() {
  return applyDecorators(
    ApiAdminCatalogRoute(
      '[CATAL-018] Create a gemstone SKU',
      'Another size, shape, color or origin is another SKU. A new one has no stock and no price.',
      { type: AdminCatalogGemstoneDto, status: 201 },
      INVALID,
    ),
    ApiNotFoundResponse({ description: '`GEMSTONE_TYPE_NOT_FOUND`' }),
    ApiConflictResponse({ description: '`SKU_EXISTS`' }),
    usableFile(),
  );
}

export function ApiUpdateGemstoneDocs() {
  return applyDecorators(
    ApiAdminCatalogRoute(
      '[CATAL-019] Change a gemstone',
      `The physical data and the SKU never change. ${HIDES}`,
      { type: AdminCatalogGemstoneDto },
      INVALID_CHANGE,
    ),
    ApiNotFoundResponse({ description: '`GEMSTONE_NOT_FOUND`' }),
    ApiConflictResponse({ description: '`GEMSTONE_CHANGED`: read it again' }),
    usableFile(),
  );
}

export function ApiListGemstoneTypesDocs() {
  return ApiAdminCatalogRoute(
    '[CATAL-020] All gemstone types',
    'By code, also the ones that are switched off. Not paged.',
    { type: AdminCatalogGemstoneTypeDto, isArray: true },
  );
}

export function ApiCreateGemstoneTypeDocs() {
  return applyDecorators(
    ApiAdminCatalogRoute(
      '[CATAL-021] Create a gemstone type',
      'Stone rules and gemstones can use the code from then on.',
      { type: AdminCatalogGemstoneTypeDto, status: 201 },
      INVALID,
    ),
    ApiConflictResponse({ description: '`GEMSTONE_TYPE_EXISTS`' }),
  );
}

export function ApiUpdateGemstoneTypeDocs() {
  return applyDecorators(
    ApiAdminCatalogRoute(
      '[CATAL-022] Change a gemstone type',
      HIDES,
      { type: AdminCatalogGemstoneTypeDto },
      INVALID_CHANGE,
    ),
    ApiNotFoundResponse({ description: '`GEMSTONE_TYPE_NOT_FOUND`' }),
    ApiConflictResponse({
      description: '`GEMSTONE_TYPE_CHANGED`: read it again',
    }),
  );
}
