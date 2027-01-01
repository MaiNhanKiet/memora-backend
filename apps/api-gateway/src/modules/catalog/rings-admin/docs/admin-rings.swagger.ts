import { applyDecorators } from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiPreconditionFailedResponse,
} from '@nestjs/swagger';
import { ApiAdminCatalogRoute } from '../../shared/docs/admin-catalog-route';
import {
  AdminCatalogTemplateDetailDto,
  AdminCatalogTemplateDto,
  AdminCatalogVariantDto,
} from '../../shared/dto/admin-catalog.response.dto';

const INVALID =
  'The body has another shape, or `CATALOG_DATA_INVALID` with every wrong field in `details`';
const FILES =
  '`ASSET_NOT_USABLE`: a file is missing, private, not uploaded or of another type, with the field in `details`';

export function ApiListAdminTemplatesDocs() {
  return ApiAdminCatalogRoute(
    '[CATAL-008] All templates',
    'Newest first, also the ones that are not published.',
    { type: AdminCatalogTemplateDto, isArray: true, paginated: true },
  );
}

export function ApiCreateTemplateDocs() {
  return applyDecorators(
    ApiAdminCatalogRoute(
      '[CATAL-009] Create a template',
      'It is not published. Upload its files first with `isPrivate: false`.',
      { type: AdminCatalogTemplateDetailDto, status: 201 },
      INVALID,
    ),
    ApiConflictResponse({ description: '`TEMPLATE_CODE_EXISTS`' }),
    ApiPreconditionFailedResponse({ description: FILES }),
  );
}

export function ApiGetAdminTemplateDocs() {
  return applyDecorators(
    ApiAdminCatalogRoute(
      '[CATAL-010] One template with all its variants',
      '`publishIssues` says what is missing before it can be published.',
      { type: AdminCatalogTemplateDetailDto },
      '`templateId` is not a UUID',
    ),
    ApiNotFoundResponse({ description: '`TEMPLATE_NOT_FOUND`' }),
  );
}

export function ApiUpdateTemplateDocs() {
  return applyDecorators(
    ApiAdminCatalogRoute(
      '[CATAL-011] Change, publish or take off sale',
      'Only the fields that are sent change. A new GLB, schema or stone rules must still suit every active variant.',
      { type: AdminCatalogTemplateDetailDto },
      `${INVALID}. \`NOTHING_TO_CHANGE\`: no field was sent.`,
    ),
    ApiNotFoundResponse({ description: '`TEMPLATE_NOT_FOUND`' }),
    ApiConflictResponse({
      description:
        '`TEMPLATE_CHANGED`: the template or one of its variants was saved meanwhile, read it again',
    }),
    ApiPreconditionFailedResponse({
      description: `With every reason in \`details\`. \`TEMPLATE_NOT_READY\`: \`GLB_MISSING\`, \`GALLERY_IMAGE_MISSING\`, \`GALLERY_EMPTY\`, \`NO_PRESET_VARIANT\`, \`MATERIAL_PRICE_MISSING\`, \`LABOR_PRICE_MISSING\`, \`GEMSTONE_MISSING\`, \`GEMSTONE_PRICE_MISSING\`. \`TEMPLATE_BREAKS_VARIANTS\`: the messages start with the SKU. ${FILES}.`,
    }),
  );
}

export function ApiCreateVariantsDocs() {
  return applyDecorators(
    ApiAdminCatalogRoute(
      '[CATAL-015] Create variants of one template',
      '1 to 200, all or nothing. The fields in `details` name the variant, for example `variants[3].sku`. A new variant has no stock.',
      { type: AdminCatalogVariantDto, status: 201, isArray: true },
      INVALID,
    ),
    ApiNotFoundResponse({ description: '`TEMPLATE_NOT_FOUND`' }),
    ApiConflictResponse({
      description:
        '`SKU_EXISTS`; `VARIANT_DUPLICATE`: the same material, size, geometry and GLB under another SKU; `TEMPLATE_CHANGED`: send it again',
    }),
    ApiPreconditionFailedResponse({
      description: `\`GLB_MISMATCH\`: \`NODE_NOT_IN_GLB\`, \`SLOT_NOT_MAPPED\`, \`GLB_NOT_READABLE\`. ${FILES}.`,
    }),
  );
}

export function ApiUpdateVariantDocs() {
  return applyDecorators(
    ApiAdminCatalogRoute(
      '[CATAL-016] Change a variant',
      'Template, material, size and SKU never change: create another SKU. Only the fields that are sent change.',
      { type: AdminCatalogVariantDto },
      `${INVALID}. \`NOTHING_TO_CHANGE\`: no field was sent.`,
    ),
    ApiNotFoundResponse({ description: '`VARIANT_NOT_FOUND`' }),
    ApiConflictResponse({
      description:
        '`VARIANT_CHANGED` or `TEMPLATE_CHANGED`: read it again; `VARIANT_DUPLICATE`',
    }),
    ApiPreconditionFailedResponse({
      description: `\`GLB_MISMATCH\`. ${FILES}.`,
    }),
  );
}
