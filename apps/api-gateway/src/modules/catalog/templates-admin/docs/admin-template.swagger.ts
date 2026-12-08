import { applyDecorators } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  AdminTemplateDetailResponseDto,
  TemplateResponseDto,
} from '../../browse/dto/catalog-response.dto';

export function ApiListAdminTemplatesDocs() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: 'List ring templates for catalog administration',
      description:
        'Requires CATALOG_TEMPLATE_MANAGE. Omitting status includes DRAFT, ACTIVE and ARCHIVED templates.',
    }),
    ApiSuccessResponse({
      type: TemplateResponseDto,
      isArray: true,
      paginated: true,
      description: 'Paginated ring templates',
    }),
    ApiResponse({
      status: 403,
      description: 'Catalog management permission is required',
    }),
  );
}

export function ApiGetAdminTemplateDocs() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: 'Get a ring template in any status',
      description:
        'Requires CATALOG_TEMPLATE_MANAGE. Includes `variants` in every status (ACTIVE and inactive).',
    }),
    ApiParam({ name: 'templateId', description: 'Template UUID' }),
    ApiSuccessResponse({
      type: AdminTemplateDetailResponseDto,
      description: 'Ring template details with its variants in every status',
    }),
    ApiResponse({
      status: 403,
      description: 'Catalog management permission is required',
    }),
    ApiResponse({ status: 404, description: 'Template not found' }),
  );
}

export function ApiCreateTemplateDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[CATAL-005] Create a new ring template (DRAFT)',
      description:
        'Requires CATALOG_TEMPLATE_MANAGE. Creates an unpublished template in DRAFT status.',
    }),
    ApiBearerAuth(),
    ApiResponse({ status: 201, description: 'Template created successfully' }),
    ApiResponse({ status: 409, description: 'Template code already exists' }),
    ApiResponse({ status: 403, description: 'Forbidden (Missing permission)' }),
  );
}

export function ApiUpdateTemplateDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[CATAL-006] Update ring template details',
      description:
        'Requires CATALOG_TEMPLATE_MANAGE. Updates name, description, glb asset key or personalization packages. Send expectedUpdatedAt (the updatedAt you read) to avoid overwriting another editor; a mismatch returns 409 TEMPLATE_CHANGED:<currentUpdatedAt> and nothing is changed.',
    }),
    ApiBearerAuth(),
    ApiParam({ name: 'templateId', description: 'Template UUID' }),
    ApiResponse({ status: 200, description: 'Template updated successfully' }),
    ApiResponse({ status: 404, description: 'Template not found' }),
    ApiResponse({
      status: 409,
      description:
        'TEMPLATE_CHANGED:<currentUpdatedAt>: the template changed since expectedUpdatedAt',
    }),
  );
}

export function ApiPublishTemplateDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[CATAL-007] Publish ring template (DRAFT -> ACTIVE)',
      description:
        'Requires CATALOG_TEMPLATE_MANAGE. Needs at least one sellable variant, a non-empty reachable glbAssetKey and exactly one primary gallery image. Optional body `expectedUpdatedAt` guards against concurrent edits.',
    }),
    ApiBearerAuth(),
    ApiParam({ name: 'templateId', description: 'Template UUID' }),
    ApiResponse({ status: 200, description: 'Template published to catalog' }),
    ApiResponse({ status: 400, description: 'Template has no variants' }),
    ApiResponse({
      status: 409,
      description:
        'TEMPLATE_ASSET_REQUIRED, TEMPLATE_ASSET_UNAVAILABLE:<url>, TEMPLATE_PRIMARY_IMAGE_REQUIRED or TEMPLATE_CHANGED:<updatedAt>',
    }),
  );
}

export function ApiCreateGalleryUploadUrlsDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[G08.4a] Presigned PUT URLs for template gallery images',
      description:
        'Requires CATALOG_TEMPLATE_MANAGE. 1 to 5 files of image/jpeg, image/png or image/webp, up to 5 MB each. Upload each file with PUT to `uploadUrl` using the same Content-Type and exact byte length, then save the list with PUT .../gallery.',
    }),
    ApiBearerAuth(),
    ApiParam({ name: 'templateId', description: 'Template UUID' }),
    ApiResponse({
      status: 200,
      description:
        'Array of { assetKey, uploadUrl, expiresInSeconds, contentType } in request order',
    }),
    ApiResponse({ status: 404, description: 'Template not found' }),
    ApiResponse({
      status: 503,
      description:
        'CATALOG_STORAGE_UNAVAILABLE: catalog storage not configured',
    }),
  );
}

export function ApiReplaceTemplateGalleryDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[G08.4a] Replace the whole template gallery',
      description:
        'Requires CATALOG_TEMPLATE_MANAGE. Covers add, delete, replace, reorder and choose primary in one call. Max 5 images, exactly one primary when not empty. New objects must already be uploaded with the right type and size. Removed objects are dropped from the list only (not deleted from storage).',
    }),
    ApiBearerAuth(),
    ApiParam({ name: 'templateId', description: 'Template UUID' }),
    ApiSuccessResponse({
      type: TemplateResponseDto,
      description: 'Template with the new galleryImages and galleryRevision',
    }),
    ApiResponse({ status: 400, description: 'Invalid gallery or object' }),
    ApiResponse({ status: 404, description: 'Template not found' }),
    ApiResponse({ status: 409, description: 'GALLERY_CHANGED:<revision>' }),
    ApiResponse({
      status: 503,
      description:
        'CATALOG_STORAGE_UNAVAILABLE: catalog storage not configured',
    }),
  );
}

export function ApiArchiveTemplateDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[CATAL-008] Archive ring template (ACTIVE -> ARCHIVED)',
      description:
        'Requires CATALOG_TEMPLATE_MANAGE. Deactivates template from public catalog browse.',
    }),
    ApiBearerAuth(),
    ApiParam({ name: 'templateId', description: 'Template UUID' }),
    ApiResponse({ status: 200, description: 'Template archived successfully' }),
  );
}
