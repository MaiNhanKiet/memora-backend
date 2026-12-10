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
        'TEMPLATE_ARCHIVED when the template is ARCHIVED; TEMPLATE_CHANGED:<currentUpdatedAt> when expectedTemplateUpdatedAt no longer matches the template.',
    }),
  );
}

export function ApiUpdateVariantDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[CATAL-014] Update template variant',
      description:
        'Requires CATALOG_VARIANT_MANAGE. Updates sizing deltas, wall thickness and engraving depths, and the retail collections (`collectionCodes`) the variant is sold in.',
    }),
    ApiBearerAuth(),
    ApiParam({ name: 'variantId', description: 'Variant UUID' }),
    ApiResponse({ status: 200, description: 'Variant updated successfully' }),
    ApiResponse({ status: 404, description: 'Variant not found' }),
    ApiResponse({
      status: 409,
      description:
        'VARIANT_CHANGED:<currentUpdatedAt> when expectedUpdatedAt no longer matches the variant; TEMPLATE_CHANGED:<currentUpdatedAt> when expectedTemplateUpdatedAt no longer matches the parent template.',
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
        'COMPATIBILITY_CHANGED:<currentRevision> when expectedRevision no longer matches the stored option set.',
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
        'Requires CATALOG_VARIANT_MANAGE. Cập nhật giới hạn resize (max up/down delta, added metal allowed).',
    }),
    ApiBearerAuth(),
    ApiResponse({
      status: 200,
      description: 'Resize policy updated successfully',
    }),
    ApiResponse({
      status: 409,
      description:
        'VARIANT_CHANGED:<currentUpdatedAt> when expectedUpdatedAt no longer matches the variant.',
    }),
  );
}
