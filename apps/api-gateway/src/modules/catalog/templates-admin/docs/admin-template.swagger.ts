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
import { AdminGemstoneLayoutResponseDto } from '../dto/gemstone-layout.dto';

export function ApiListAdminTemplatesDocs() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: 'List ring templates for catalog administration',
      description:
        'Requires CATALOG_TEMPLATE_MANAGE. Omitting status includes DRAFT, ACTIVE, PAUSED and ARCHIVED templates.',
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
        'Requires CATALOG_TEMPLATE_MANAGE. Updates name, description, stone layout or personalization packages. Send expectedUpdatedAt (the updatedAt you read) to avoid overwriting another editor; a mismatch returns 409 TEMPLATE_CHANGED:<currentUpdatedAt> and nothing is changed.\n\n**Breaking change (CAT-GLB01):** `glbAssetKey` is no longer accepted; a body with it is rejected with 400 (`property glbAssetKey should not exist`). Change the GLB with POST .../glb/uploads, POST .../glb and POST .../glb/pending/apply.',
    }),
    ApiBearerAuth(),
    ApiParam({ name: 'templateId', description: 'Template UUID' }),
    ApiResponse({ status: 200, description: 'Template updated successfully' }),
    ApiResponse({
      status: 400,
      description:
        'Invalid body, including the removed glbAssetKey (TEMPLATE_GLB_NOT_EDITABLE from the service)',
    }),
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
        'Requires CATALOG_TEMPLATE_MANAGE. Needs at least one sellable variant, a non-empty reachable GLB and exactly one primary gallery image. Optional body `expectedUpdatedAt` guards against concurrent edits.',
    }),
    ApiBearerAuth(),
    ApiParam({ name: 'templateId', description: 'Template UUID' }),
    ApiResponse({ status: 200, description: 'Template published to catalog' }),
    ApiResponse({ status: 400, description: 'Template has no variants' }),
    ApiResponse({
      status: 409,
      description:
        'TEMPLATE_ASSET_REQUIRED, TEMPLATE_ASSET_UNAVAILABLE:<url>, TEMPLATE_PRIMARY_IMAGE_REQUIRED, TEMPLATE_GEMSTONES_REQUIRED:<groupCode>[,<groupCode>...] (a required gemstone group has no ACTIVE stone for some ACTIVE variant), TEMPLATE_CHANGED:<updatedAt>, or TEMPLATE_PAUSED (use POST .../resume)',
    }),
  );
}

export function ApiPauseTemplateDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[CAT-PAUSE] Pause a ring template (ACTIVE -> PAUSED)',
      description:
        'Requires CATALOG_TEMPLATE_MANAGE. Hides the template from the public catalog and blocks new quotes, carts and checkouts; orders already placed go on (Final Quote, payment, production). Prices, stock, variants and the gemstone layout stay editable as for an ACTIVE template. Pausing a PAUSED template returns it unchanged.',
    }),
    ApiBearerAuth(),
    ApiParam({ name: 'templateId', description: 'Template UUID' }),
    ApiSuccessResponse({ type: TemplateResponseDto }),
    ApiResponse({ status: 404, description: 'Template not found' }),
    ApiResponse({
      status: 409,
      description:
        'TEMPLATE_NOT_ACTIVE (DRAFT), TEMPLATE_ARCHIVED, TEMPLATE_CHANGED:<updatedAt>',
    }),
  );
}

export function ApiResumeTemplateDocs() {
  return applyDecorators(
    ApiOperation({
      summary:
        '[CAT-PAUSE] Sell a paused ring template again (PAUSED -> ACTIVE)',
      description:
        'Requires CATALOG_TEMPLATE_MANAGE. No new publish: GLB, images and gemstone layout are kept. Same rules as publish. Resuming an ACTIVE template returns it unchanged.',
    }),
    ApiBearerAuth(),
    ApiParam({ name: 'templateId', description: 'Template UUID' }),
    ApiSuccessResponse({ type: TemplateResponseDto }),
    ApiResponse({ status: 404, description: 'Template not found' }),
    ApiResponse({
      status: 409,
      description:
        'TEMPLATE_NO_SELLABLE_VARIANT, TEMPLATE_ASSET_REQUIRED, TEMPLATE_ASSET_UNAVAILABLE:<url>, TEMPLATE_PRIMARY_IMAGE_REQUIRED, TEMPLATE_GEMSTONES_REQUIRED:<groupCode>[,<groupCode>...], TEMPLATE_NOT_PAUSED (DRAFT), TEMPLATE_ARCHIVED, TEMPLATE_CHANGED:<updatedAt>',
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
        'CATALOG_STORAGE_UNAVAILABLE: catalog storage not configured. STORAGE_UNREACHABLE: the uploaded objects could not be checked right now (timeout, refused); nothing was saved, retry.',
    }),
  );
}

const STORAGE_UNAVAILABLE = ApiResponse({
  status: 503,
  description: 'CATALOG_STORAGE_UNAVAILABLE: catalog storage not configured',
});

const GLB_UPLOAD_SHAPE =
  '{ revision, assetKey, glbUrl, sizeBytes, isValid, errors: [{ code, message, field }], nodeNames[], suggestedMapping: [{ slotId, slotCode, gemstoneGroupCode, slotIndex, nodeName }], engraveSpecJson, uploadedByUserId, uploadedAt }';

export function ApiCreateGlbUploadDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[CAT-GLB01] Presigned PUT URL for a template GLB',
      description:
        'Requires CATALOG_TEMPLATE_MANAGE. One model/gltf-binary file up to 25 MB. Upload with PUT to `uploadUrl` using Content-Type model/gltf-binary and the exact byte length, then register it with POST .../glb.',
    }),
    ApiBearerAuth(),
    ApiParam({ name: 'templateId', description: 'Template UUID' }),
    ApiResponse({
      status: 200,
      description: '{ assetKey, uploadUrl, expiresInSeconds, contentType }',
    }),
    ApiResponse({
      status: 400,
      description: 'Invalid size or ARCHIVED template',
    }),
    ApiResponse({ status: 404, description: 'Template not found' }),
    STORAGE_UNAVAILABLE,
  );
}

export function ApiRegisterGlbDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[CAT-GLB01] Register an uploaded GLB: validate, keep pending',
      description:
        'Requires CATALOG_TEMPLATE_MANAGE. Reads the GLB header and JSON chunk and checks: glTF binary v2, at most 25 MB, a node for every gemstone slot, and for a template with FINGERPRINT or SOUNDWAVE an ENGRAVE_SURFACE node with memora_engrave_json in extras (read back as the engraving spec). The result is stored as the pending GLB and replaces an earlier pending one. A DRAFT template applies a valid GLB at once (`applied: true`, mappingVersion bumped, nothing pending). An ACTIVE template keeps its current GLB until POST .../glb/pending/apply. Validation problems are returned in `glb.errors` (codes: GLB_CONTENT_TYPE_INVALID, GLB_TOO_LARGE, GLB_MAGIC_INVALID, GLB_VERSION_UNSUPPORTED, GLB_LENGTH_MISMATCH, GLB_JSON_CHUNK_INVALID, GLB_JSON_INVALID, GLB_ASSET_VERSION_UNSUPPORTED, GLB_SLOT_NODE_MISSING, GLB_NODE_NOT_FOUND, GLB_NODE_NAME_AMBIGUOUS, GLB_NODE_REUSED, GLB_NODE_NAME_TOO_LONG, GLB_MAPPING_SLOT_UNKNOWN, GLB_MAPPING_SLOT_DUPLICATE, GLB_ENGRAVE_SURFACE_MISSING, GLB_ENGRAVE_SPEC_MISSING, GLB_ENGRAVE_SPEC_INVALID); an invalid file cannot be applied. ' +
        'Concurrent edits: when the template already has a pending GLB, send its revision as expectedPendingRevision (required); with none pending, omit it or send NONE. The check runs under the template row lock, so of two Managers editing from the same pending GLB the second gets 409 GLB_PENDING_CHANGED:<revision> and the first upload is kept.',
    }),
    ApiBearerAuth(),
    ApiParam({ name: 'templateId', description: 'Template UUID' }),
    ApiResponse({
      status: 200,
      description: `{ applied, template, glb } where glb is ${GLB_UPLOAD_SHAPE}`,
    }),
    ApiResponse({
      status: 400,
      description:
        'GLB_ASSET_KEY_INVALID (key not under templates/<id>/models/), GLB_OBJECT_MISSING:<key>, ARCHIVED template',
    }),
    ApiResponse({ status: 404, description: 'Template not found' }),
    ApiResponse({
      status: 409,
      description:
        'TEMPLATE_ARCHIVED; GLB_PENDING_CHANGED:<revision|NONE> when expectedPendingRevision is missing while a GLB is pending, or does not match the stored pending GLB (read GET .../glb/pending again; NONE means nothing is pending now)',
    }),
    STORAGE_UNAVAILABLE,
  );
}

export function ApiGetPendingGlbDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[CAT-GLB01] Pending GLB of a template',
      description:
        'Requires CATALOG_TEMPLATE_MANAGE. The last registered GLB that is not applied yet, with its validation result and suggested slot/node mapping.',
    }),
    ApiBearerAuth(),
    ApiParam({ name: 'templateId', description: 'Template UUID' }),
    ApiResponse({ status: 200, description: GLB_UPLOAD_SHAPE }),
    ApiResponse({
      status: 404,
      description: 'Template not found or GLB_PENDING_NOT_FOUND',
    }),
  );
}

export function ApiApplyPendingGlbDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[CAT-GLB01] Apply the pending GLB with a confirmed mapping',
      description:
        'Requires CATALOG_TEMPLATE_MANAGE. Swaps the GLB, the slot node names and the engraving spec in one transaction, increments mappingVersion, clears the pending GLB and refreshes the public catalog cache.',
    }),
    ApiBearerAuth(),
    ApiParam({ name: 'templateId', description: 'Template UUID' }),
    ApiSuccessResponse({
      type: TemplateResponseDto,
      description: 'Template with the new glbUrl and mappingVersion',
    }),
    ApiResponse({
      status: 400,
      description:
        'GLB_MAPPING_INVALID: <code:field, ...> (slot missing, unknown, duplicated, node not in the GLB, ambiguous or reused) or ARCHIVED template',
    }),
    ApiResponse({
      status: 404,
      description: 'Template not found or GLB_PENDING_NOT_FOUND',
    }),
    ApiResponse({
      status: 409,
      description:
        'GLB_PENDING_CHANGED:<revision>, GLB_PENDING_INVALID, GLB_ENGRAVE_SPEC_REQUIRED, GLB_SLOTS_CHANGED or TEMPLATE_ARCHIVED',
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

export function ApiGetGemstoneLayoutDocs() {
  return applyDecorators(
    ApiOperation({
      summary:
        '[CAT-LAYOUT] Gemstone groups, slots and allowed stones of a template',
      description:
        'Requires CATALOG_TEMPLATE_MANAGE. Works for DRAFT, ACTIVE and ARCHIVED templates (the public configuration-options read only serves ACTIVE ones). compatibilities lists every variant x group with the revision PUT /admin/catalog/compatibilities expects.',
    }),
    ApiBearerAuth(),
    ApiParam({ name: 'templateId', description: 'Template UUID' }),
    ApiSuccessResponse({ type: AdminGemstoneLayoutResponseDto }),
    ApiResponse({ status: 404, description: 'Template not found' }),
  );
}

export function ApiReplaceGemstoneLayoutDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[CAT-LAYOUT] Replace the gemstone layout of a template',
      description:
        'Requires CATALOG_TEMPLATE_MANAGE. Sends the whole layout. DRAFT: groups are matched by code and slots by slotIndex; a removed group also loses its allowed stones. ACTIVE: only glbNodeName may change, so orders keep their slots. Slot code defaults to GEM_SLOT_<GROUP>_<slotIndex>, glbNodeName to the slot code. Refreshes the public catalog cache.',
    }),
    ApiBearerAuth(),
    ApiParam({ name: 'templateId', description: 'Template UUID' }),
    ApiSuccessResponse({ type: AdminGemstoneLayoutResponseDto }),
    ApiResponse({
      status: 400,
      description:
        'GEMSTONE_LAYOUT_INVALID:<field>: duplicate group/slot code, slotIndex or glbNodeName, a group without slots, more than 20 groups or 50 slots',
    }),
    ApiResponse({ status: 404, description: 'Template not found' }),
    ApiResponse({
      status: 409,
      description:
        'GEMSTONE_LAYOUT_CHANGED:<revision> (stale expectedRevision), GEMSTONE_LAYOUT_LOCKED (ACTIVE template, more than glbNodeName changed), GEMSTONE_SLOT_IN_USE (an order uses a removed slot), TEMPLATE_ARCHIVED',
    }),
  );
}
