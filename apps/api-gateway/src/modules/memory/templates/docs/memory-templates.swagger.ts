import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { ApiMemoryOwnerRoute } from '../../cards/docs/memory-cards.swagger';
import {
  ManagedMemoryTemplateDto,
  MemoryTemplateOptionDto,
} from '../dto/memory-templates.dto';

const INVALID = () =>
  ApiBadRequestResponse({
    description:
      'Not valid. `MEMORY_TEMPLATE_INVALID` with `details`, for example `TOO_MANY_IMAGES`, `SLOT_KEY_TWICE`, `PREVIEW_INVALID`',
  });
const NOT_FOUND = () =>
  ApiNotFoundResponse({ description: '`MEMORY_TEMPLATE_NOT_FOUND`' });
const STORAGE_AWAY = () =>
  ApiServiceUnavailableResponse({ description: '`ASSET_STORAGE_UNAVAILABLE`' });

export function ApiListActiveTemplatesDocs() {
  return applyDecorators(
    ApiMemoryOwnerRoute(
      'The templates a memory can have',
      'Only those that are switched on, in the order of the shop.',
    ),
    ApiSuccessResponse({ type: MemoryTemplateOptionDto, isArray: true }),
  );
}

function ApiStaffRoute(summary: string, description: string) {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({
      summary,
      description: `Requires \`catalog.manage\`. ${description}`,
    }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse(),
  );
}

export function ApiListTemplatesDocs() {
  return applyDecorators(
    ApiStaffRoute('All memory templates', 'Also those that are switched off.'),
    ApiSuccessResponse({ type: ManagedMemoryTemplateDto, isArray: true }),
  );
}

export function ApiGetTemplateDocs() {
  return applyDecorators(
    ApiStaffRoute('One memory template', ''),
    ApiSuccessResponse({ type: ManagedMemoryTemplateDto }),
    NOT_FOUND(),
  );
}

export function ApiCreateTemplateDocs() {
  return applyDecorators(
    ApiStaffRoute('Add a memory template', 'It is switched on at once.'),
    ApiSuccessResponse({ type: ManagedMemoryTemplateDto, status: 201 }),
    INVALID(),
    ApiConflictResponse({ description: '`MEMORY_TEMPLATE_CODE_EXISTS`' }),
    STORAGE_AWAY(),
  );
}

export function ApiUpdateTemplateDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'Change a memory template',
      'Fields that are not sent stay. The memories that have it change with it and lose nothing. It cannot be deleted: switch it off.',
    ),
    ApiSuccessResponse({ type: ManagedMemoryTemplateDto }),
    INVALID(),
    NOT_FOUND(),
    ApiConflictResponse({
      description: '`MEMORY_TEMPLATE_STALE`: load it again',
    }),
    STORAGE_AWAY(),
  );
}
