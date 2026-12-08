import { applyDecorators } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiQuery, ApiResponse } from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  CollectionDetailResponseDto,
  CollectionSummaryResponseDto,
  GemstoneOptionResponseDto,
  GemstoneSlotResponseDto,
  MaterialResponseDto,
  Template3DAssetsResponseDto,
  TemplateConfigurationOptionsResponseDto,
  TemplateResponseDto,
  TemplateVariantResponseDto,
  ValidateConfigurationResponseDto,
} from '../dto';

export function ApiListTemplatesDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[CATAL-001] List ring templates',
      description: 'Search and filter active ring templates with pagination',
    }),
    ApiQuery({ name: 'page', required: false, type: Number, example: 1 }),
    ApiQuery({ name: 'limit', required: false, type: Number, example: 20 }),
    ApiQuery({
      name: 'gender',
      required: false,
      type: String,
      example: 'WOMEN',
    }),
    ApiQuery({
      name: 'search',
      required: false,
      type: String,
      example: 'Classic',
    }),
    ApiSuccessResponse({
      type: TemplateResponseDto,
      status: 200,
      description: 'Paginated list of ring templates',
      isArray: true,
      paginated: true,
    }),
  );
}

export function ApiGetTemplateByIdDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[CATAL-002] Get ring template by ID',
      description: 'Get full details of a specific active ring template',
    }),
    ApiParam({
      name: 'templateId',
      type: String,
      description: 'Template UUID',
    }),
    ApiSuccessResponse({
      type: TemplateResponseDto,
      status: 200,
      description: 'Template details',
    }),
    ApiResponse({ status: 404, description: 'Template not found' }),
  );
}

export function ApiGetTemplateConfigurationOptionsDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[CATAL-003] Get configuration options for 3D configurator',
      description:
        'Aggregated options including materials, variants, gemstone slots, and packages',
    }),
    ApiParam({
      name: 'templateId',
      type: String,
      description: 'Template UUID',
    }),
    ApiSuccessResponse({
      type: TemplateConfigurationOptionsResponseDto,
      status: 200,
      description: 'Aggregated configuration options',
    }),
    ApiResponse({ status: 404, description: 'Template not found' }),
  );
}

export function ApiGetTemplate3DAssetsDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[CATAL-004] Get template 3D assets',
      description: 'GLB model asset URL and anchor nodes metadata',
    }),
    ApiParam({
      name: 'templateId',
      type: String,
      description: 'Template UUID',
    }),
    ApiSuccessResponse({
      type: Template3DAssetsResponseDto,
      status: 200,
      description: '3D assets and anchor nodes',
    }),
    ApiResponse({ status: 404, description: 'Template not found' }),
  );
}

export function ApiListMaterialsDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[CATAL-009] List available jewellery materials',
      description: 'List active materials (gold types, platinum, etc.)',
    }),
    ApiSuccessResponse({
      type: MaterialResponseDto,
      status: 200,
      description: 'List of materials',
      isArray: true,
    }),
  );
}

export function ApiListTemplateVariantsDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[CATAL-012] List template variants',
      description:
        'List variants including standard sizes and resize boundaries for a template',
    }),
    ApiParam({
      name: 'templateId',
      type: String,
      description: 'Template UUID',
    }),
    ApiQuery({
      name: 'materialId',
      required: false,
      type: String,
      description: 'Optional material UUID filter',
    }),
    ApiSuccessResponse({
      type: TemplateVariantResponseDto,
      status: 200,
      description: 'List of template variants',
      isArray: true,
    }),
  );
}

export function ApiListGemstoneOptionsDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[CATAL-015] List gemstone options',
      description:
        'Search and filter gemstone options with pagination and certified indicator',
    }),
    ApiQuery({ name: 'page', required: false, type: Number, example: 1 }),
    ApiQuery({ name: 'limit', required: false, type: Number, example: 20 }),
    ApiQuery({
      name: 'stoneType',
      required: false,
      type: String,
      example: 'DIAMOND',
    }),
    ApiQuery({
      name: 'shape',
      required: false,
      type: String,
      example: 'ROUND',
    }),
    ApiQuery({
      name: 'isCertified',
      required: false,
      type: Boolean,
      example: true,
    }),
    ApiSuccessResponse({
      type: GemstoneOptionResponseDto,
      status: 200,
      description: 'Paginated list of gemstone options',
      isArray: true,
      paginated: true,
    }),
  );
}

export function ApiListGemstoneSlotsDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[CATAL-016] List gemstone slots for template',
      description: 'List stone placement slots and node anchors',
    }),
    ApiParam({
      name: 'templateId',
      type: String,
      description: 'Template UUID',
    }),
    ApiSuccessResponse({
      type: GemstoneSlotResponseDto,
      status: 200,
      description: 'List of gemstone slots',
      isArray: true,
    }),
  );
}

export function ApiValidateConfigurationDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[CATAL-021] Validate ring configuration before add to cart',
      description:
        'Verify resize boundaries, slot stone requirements, and compatibility. Returns 201 for both a valid and an invalid configuration: read `data.isValid`; when false, `data.validationErrors` lists the business errors, and it is an empty array when valid.',
    }),
    ApiSuccessResponse({
      type: ValidateConfigurationResponseDto,
      status: 201,
      description:
        'Validation result. `isValid` is true or false; `validationErrors` is [] when valid.',
    }),
    ApiResponse({
      status: 400,
      description: 'Request body does not match the schema',
    }),
  );
}

export function ApiListCollectionsDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[MOB-CAT-02] List retail collections',
      description:
        'Collections that currently have at least one sellable variant (variant, template and material ACTIVE), sorted by sortOrder. Collection names and order are fixed in code.',
    }),
    ApiSuccessResponse({
      type: CollectionSummaryResponseDto,
      status: 200,
      description: 'Collections with template and variant counts',
      isArray: true,
    }),
  );
}

export function ApiGetCollectionByCodeDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[MOB-CAT-02] Get a retail collection',
      description:
        'Templates and sellable variant ids of one collection (AURELIA, ROSERAIE, NOCTURNE, LUMIERE). A known collection with nothing sellable returns 200 with templates [].',
    }),
    ApiParam({
      name: 'code',
      type: String,
      description: 'Collection code',
      example: 'AURELIA',
    }),
    ApiSuccessResponse({
      type: CollectionDetailResponseDto,
      status: 200,
      description: 'Collection detail',
    }),
    ApiResponse({ status: 404, description: 'Unknown collection code' }),
  );
}
