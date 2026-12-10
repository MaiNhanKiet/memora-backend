import { applyDecorators } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { InitiateMediaUploadResponseDto } from '../../contents/dto/memory-content.dto';
import {
  DeleteMemoryTemplateResponseDto,
  MemoryTemplateAdminDto,
  MemoryTemplateOptionDto,
  SetCardTemplateResponseDto,
} from '../dto/memory-template.dto';

const ADMIN_FORBIDDEN = ApiResponse({
  status: 403,
  description: 'MEMORY_TEMPLATE_MANAGE is required (Admin only)',
});
const TEMPLATE_PARAM = ApiParam({
  name: 'templateId',
  description: 'Template UUID',
});
const TEMPLATE_BODY_ERRORS =
  'Invalid body (VALIDATION_ERROR: unknown field, bad color, more than 50 sample sections, layoutJson not a JSON object or over 8 KB), MEMORY_TEMPLATE_INVALID, MEMORY_LAYOUT_INVALID, MEMORY_TEMPLATE_ASSET_NOT_UPLOADED (image key not uploaded) or MEMORY_MEDIA_TYPE_MISMATCH (image key is not jpeg, png or webp)';

export function ApiListAdminMemoryTemplatesDocs() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: '[MT-01] List Digital Memory templates (Admin)',
      description:
        'Requires MEMORY_TEMPLATE_MANAGE. Every template (or one status) by sortOrder, with usageCount: the cards that use it.',
    }),
    ApiSuccessResponse({ type: MemoryTemplateAdminDto, isArray: true }),
    ADMIN_FORBIDDEN,
  );
}

export function ApiGetAdminMemoryTemplateDocs() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: '[MT-02] Get a Digital Memory template (Admin)',
      description: 'Requires MEMORY_TEMPLATE_MANAGE.',
    }),
    TEMPLATE_PARAM,
    ApiSuccessResponse({ type: MemoryTemplateAdminDto }),
    ADMIN_FORBIDDEN,
    ApiResponse({ status: 404, description: 'MEMORY_TEMPLATE_NOT_FOUND' }),
  );
}

export function ApiCreateMemoryTemplateDocs() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: '[MT-03] Create a Digital Memory template (Admin)',
      description:
        'Requires MEMORY_TEMPLATE_MANAGE. The template starts ACTIVE. The code is unique and never changes. Upload images first with POST /admin/memory/templates/media/initiate.',
    }),
    ApiSuccessResponse({ type: MemoryTemplateAdminDto, status: 201 }),
    ApiResponse({ status: 400, description: TEMPLATE_BODY_ERRORS }),
    ADMIN_FORBIDDEN,
    ApiResponse({
      status: 409,
      description:
        'MEMORY_TEMPLATE_CODE_EXISTS, or MEMORY_TEMPLATE_KIT_ID_EXISTS',
    }),
  );
}

export function ApiUpdateMemoryTemplateDocs() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: '[MT-04] Edit a Digital Memory template (Admin)',
      description:
        'Requires MEMORY_TEMPLATE_MANAGE. Sent fields change, others stay; the code cannot change. The template is a live reference: every card using it shows the change. INACTIVE hides it from customers, cards already using it keep it.',
    }),
    TEMPLATE_PARAM,
    ApiSuccessResponse({ type: MemoryTemplateAdminDto }),
    ApiResponse({ status: 400, description: TEMPLATE_BODY_ERRORS }),
    ADMIN_FORBIDDEN,
    ApiResponse({ status: 404, description: 'MEMORY_TEMPLATE_NOT_FOUND' }),
    ApiResponse({
      status: 409,
      description:
        'MEMORY_TEMPLATE_STALE: the template changed since expectedUpdatedAt; nothing was changed. MEMORY_TEMPLATE_KIT_ID_EXISTS: another template has this kitTemplateId.',
    }),
  );
}

export function ApiDeleteMemoryTemplateDocs() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: '[MT-05] Delete a Digital Memory template (Admin)',
      description:
        'Requires MEMORY_TEMPLATE_MANAGE. A template used by a card becomes INACTIVE ({ result: "DEACTIVATED", usageCount }); cards keep showing it. An unused template is deleted ({ result: "DELETED" }).',
    }),
    TEMPLATE_PARAM,
    ApiSuccessResponse({ type: DeleteMemoryTemplateResponseDto }),
    ADMIN_FORBIDDEN,
    ApiResponse({ status: 404, description: 'MEMORY_TEMPLATE_NOT_FOUND' }),
  );
}

export function ApiInitiateTemplateMediaUploadDocs() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary:
        '[MT-06] Upload URL for a template preview or background image (Admin)',
      description:
        'Requires MEMORY_TEMPLATE_MANAGE. image/jpeg, image/png or image/webp, at most 10 MB. PUT the file to uploadUrl with the same Content-Type, then send assetKey as previewAssetKey or backgroundAssetKey. Keys look like memory-templates/{random}/{file}.',
    }),
    ApiSuccessResponse({ type: InitiateMediaUploadResponseDto }),
    ApiResponse({
      status: 400,
      description:
        'MEMORY_MEDIA_TYPE_NOT_ALLOWED, or a size outside 1 byte to 10 MB',
    }),
    ADMIN_FORBIDDEN,
  );
}

export function ApiListActiveMemoryTemplatesDocs() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: '[MT-07] Templates a customer can choose',
      description:
        'Requires MEMORY_MANAGE_OWN. ACTIVE templates by sortOrder. sampleSections only pre-fill an empty card in the app. Kit templates carry kitTemplateId (MEMORA Digital Memory Kit registry id) and templateVersion; their sampleSections bind content items through layoutJson: {"slot": "<photo slot id>"} for IMAGE, {"field": "<field id>", "maxLength": n} for TEXT.',
    }),
    ApiSuccessResponse({ type: MemoryTemplateOptionDto, isArray: true }),
    ApiResponse({ status: 403, description: 'MEMORY_MANAGE_OWN is required' }),
  );
}

export function ApiSetCardTemplateDocs() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: '[MT-08] Choose, change or clear the template of my card',
      description:
        "Requires MEMORY_MANAGE_OWN. Card owner only. Changes the look only: contents and their revision stay the same. Resending the card's current template succeeds even when it is INACTIVE. Same ring and P1 eligibility as editing contents. MK-03: a new template pins its current templateVersion on the card; the same template keeps the pinned version unless templateVersion is sent (choosing it again pins the current one). signatureVisible sets whether the FP/SW signature shows on the artwork; absent keeps it.",
    }),
    ApiParam({ name: 'cardId', description: 'Memory card UUID' }),
    ApiSuccessResponse({ type: SetCardTemplateResponseDto }),
    ApiResponse({
      status: 400,
      description:
        'templateId is not a UUID or null, templateVersion is not an integer >= 1, or signatureVisible is not a boolean',
    }),
    ApiResponse({
      status: 403,
      description: 'Not the card owner, or MEMORY_MANAGE_OWN is missing',
    }),
    ApiResponse({
      status: 404,
      description:
        'Memory card not found, or MEMORY_TEMPLATE_NOT_FOUND (unknown or INACTIVE template)',
    }),
    ApiResponse({
      status: 409,
      description:
        "MEMORY_CARD_NOT_EDITABLE (card DISABLED, DELETED or ERASED), the ring is not eligible / P1 not confirmed, or MEMORY_TEMPLATE_VERSION_CHANGED:<current version> (templateVersion differs from the template's current version; nothing was changed)",
    }),
  );
}
