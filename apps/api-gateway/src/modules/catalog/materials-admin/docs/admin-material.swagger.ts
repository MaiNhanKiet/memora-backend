import { applyDecorators } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
} from '@nestjs/swagger';

export function ApiCreateMaterialDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[CATAL-010] Create new material definition',
      description:
        'Requires CATALOG_OPTION_MANAGE. Defines gold, platinum, or silver alloy specifications.',
    }),
    ApiBearerAuth(),
    ApiResponse({ status: 201, description: 'Material created successfully' }),
    ApiResponse({ status: 409, description: 'Material code already exists' }),
    ApiResponse({ status: 403, description: 'Forbidden (Missing permission)' }),
  );
}

export function ApiUpdateMaterialDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[CATAL-011] Update material details',
      description: 'Requires CATALOG_OPTION_MANAGE. Updates purity or color.',
    }),
    ApiBearerAuth(),
    ApiParam({ name: 'materialId', description: 'Material UUID' }),
    ApiResponse({ status: 200, description: 'Material updated successfully' }),
    ApiResponse({ status: 404, description: 'Material not found' }),
    ApiResponse({
      status: 409,
      description:
        'MATERIAL_CHANGED:<currentUpdatedAt> when expectedUpdatedAt no longer matches the material.',
    }),
  );
}

export function ApiCreateVariantDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[CATAL-013] Create template variant',
      description:
        'Requires CATALOG_VARIANT_MANAGE. Links template to material with size and wall thickness specifications.',
    }),
    ApiBearerAuth(),
    ApiResponse({ status: 201, description: 'Variant created successfully' }),
    ApiResponse({ status: 404, description: 'Template or material not found' }),
    ApiResponse({
      status: 409,
      description:
        'TEMPLATE_ARCHIVED when the template is ARCHIVED; TEMPLATE_CHANGED:<currentUpdatedAt> when expectedTemplateUpdatedAt no longer matches the template; VARIANT_EXISTS:<variantId>:<status> when the template already has this material and standard size (sell it again with PATCH status ACTIVE).',
    }),
  );
}

export function ApiUpdateVariantDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[CATAL-014] Update template variant',
      description:
        'Requires CATALOG_VARIANT_MANAGE. Updates sizing deltas, wall thickness and engraving depths, the retail collections (`collectionCodes`) and `status`: INACTIVE stops selling the variant (hidden from the catalog, no new quote, cart or checkout; orders already placed go on), ACTIVE sells it again. A DRAFT template changes freely.',
    }),
    ApiBearerAuth(),
    ApiParam({ name: 'variantId', description: 'Variant UUID' }),
    ApiResponse({ status: 200, description: 'Variant updated successfully' }),
    ApiResponse({ status: 404, description: 'Variant not found' }),
    ApiResponse({
      status: 409,
      description:
        'VARIANT_CHANGED:<currentUpdatedAt> when expectedUpdatedAt no longer matches the variant; TEMPLATE_CHANGED:<currentUpdatedAt> when expectedTemplateUpdatedAt no longer matches the parent template; TEMPLATE_ARCHIVED (status change on an ARCHIVED template); VARIANT_LAST_ACTIVE (an ACTIVE template must keep one sellable variant); MATERIAL_INACTIVE (selling again needs an ACTIVE material).',
    }),
    ApiResponse({
      status: 400,
      description:
        'VARIANT_STATUS_INVALID: status other than ACTIVE or INACTIVE',
    }),
  );
}

export function ApiCreateGemstoneOptionDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[CATAL-017] Create gemstone option',
      description:
        'Requires CATALOG_OPTION_MANAGE. Creates gemstone spec (diamond/sapphire cut, dimensions, grade).',
    }),
    ApiBearerAuth(),
    ApiResponse({
      status: 201,
      description: 'Gemstone option created successfully',
    }),
    ApiResponse({ status: 409, description: 'Code already exists' }),
  );
}

export function ApiUpdateCompatibilitiesDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[CATAL-018] Update template compatibilities',
      description:
        'Requires CATALOG_OPTION_MANAGE. Sets allowed gemstone options for a template variant slot group.',
    }),
    ApiBearerAuth(),
    ApiResponse({
      status: 200,
      description:
        'Compatibilities updated successfully; the response carries the new `revision`.',
    }),
    ApiResponse({
      status: 409,
      description:
        'COMPATIBILITY_CHANGED:<currentRevision> when expectedRevision no longer matches the stored option set; GEMSTONE_GROUP_REQUIRED:<groupCode> when an ACTIVE or PAUSED template would leave a required group of an ACTIVE variant without any ACTIVE stone (a DRAFT template changes freely).',
    }),
    ApiResponse({
      status: 404,
      description:
        'Variant not found, or GEMSTONE_GROUP_NOT_IN_TEMPLATE when the group belongs to another template. Works for DRAFT templates too; read the sets with GET /admin/catalog/templates/{templateId}/gemstone-layout.',
    }),
  );
}

export function ApiUpdateResizePoliciesDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[CATAL-020] Update resize policies',
      description:
        'Requires CATALOG_VARIANT_MANAGE. Updates the resize limits (max up/down delta, added metal allowed) of DRAFT, ACTIVE and PAUSED templates. Orders already placed keep their target size (Final Quote does not re-check the range). The GET list returns each variant `status`.',
    }),
    ApiBearerAuth(),
    ApiResponse({
      status: 200,
      description: 'Resize policy updated successfully',
    }),
    ApiResponse({
      status: 409,
      description:
        'VARIANT_CHANGED:<currentUpdatedAt> when expectedUpdatedAt no longer matches the variant; TEMPLATE_ARCHIVED for a variant of an ARCHIVED template.',
    }),
  );
}
