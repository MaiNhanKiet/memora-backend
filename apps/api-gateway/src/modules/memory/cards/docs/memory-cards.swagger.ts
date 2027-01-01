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
import {
  MemoryCardDto,
  MemoryContentDto,
} from '../dto/memory-cards.response.dto';

const NOT_FOUND = () =>
  ApiNotFoundResponse({
    description: '`MEMORY_NOT_FOUND`: also for a memory of somebody else',
  });
const STORAGE_AWAY = () =>
  ApiServiceUnavailableResponse({ description: '`ASSET_STORAGE_UNAVAILABLE`' });

export function ApiMemoryOwnerRoute(summary: string, description: string) {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({
      summary,
      description: `The signed-in buyer of the ring. ${description}`,
    }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse({
      description: '`MEMORY_CUSTOMER_ONLY`: a staff account',
    }),
  );
}

export function ApiListMemoryCardsDocs() {
  return applyDecorators(
    ApiMemoryOwnerRoute(
      'The digital memories of my rings',
      'Newest first. There is one for each ring with a memory once the deposit is paid. A guest who bought opens them after making an account.',
    ),
    ApiSuccessResponse({
      type: MemoryCardDto,
      isArray: true,
      paginated: true,
    }),
  );
}

export function ApiGetMemoryCardDocs() {
  return applyDecorators(
    ApiMemoryOwnerRoute('One digital memory', 'Without its content.'),
    ApiSuccessResponse({ type: MemoryCardDto }),
    NOT_FOUND(),
  );
}

export function ApiGetMemoryContentDocs() {
  return applyDecorators(
    ApiMemoryOwnerRoute(
      'What is in a memory',
      'By slot of its template, without a PIN. The links of the files end after ten minutes.',
    ),
    ApiSuccessResponse({ type: MemoryContentDto }),
    NOT_FOUND(),
  );
}

export function ApiSaveMemoryContentDocs() {
  return applyDecorators(
    ApiMemoryOwnerRoute(
      'Save what is in a memory',
      'The whole content. At most 6 pictures of 5 MB and one sound of 60 seconds; upload them first with `POST /assets/uploads` (`isPrivate: true`). The page has to check the length of a sound: the server cannot measure it. A file that is not used any more is deleted. Never changes the engraving. Of a DISABLED memory things can only be taken out: send what stays exactly as it is, or no slots to delete everything.',
    ),
    ApiSuccessResponse({ type: MemoryContentDto }),
    ApiBadRequestResponse({
      description:
        '`MEMORY_CONTENT_INVALID` with `details`: `SLOT_UNKNOWN`, `SLOT_TWICE`, `TEXT_REQUIRED`, `TEXT_TOO_LONG`, `TEXT_INVALID`, `FILE_REQUIRED`, `FILE_NOT_FOUND`, `FILE_TYPE_WRONG`, `FILE_TOO_LARGE`, `FILE_NOT_UPLOADED`, `FILE_IN_USE`',
    }),
    NOT_FOUND(),
    ApiConflictResponse({
      description:
        '`MEMORY_CHANGED`: load it again. `MEMORY_TEMPLATE_REQUIRED`: choose a template first. `MEMORY_DISABLED`: something is new or different',
    }),
    STORAGE_AWAY(),
  );
}

export function ApiChooseMemoryTemplateDocs() {
  return applyDecorators(
    ApiMemoryOwnerRoute(
      'Choose the template of a memory',
      'What is in a slot with the same key and type stays; the rest is lost, and its files are deleted. The memory keeps the template as it is now, also when it is changed later. Choose the same one again to take the changes (`newerTemplate`).',
    ),
    ApiSuccessResponse({ type: MemoryContentDto }),
    ApiNotFoundResponse({
      description: '`MEMORY_NOT_FOUND`, `MEMORY_TEMPLATE_NOT_FOUND`',
    }),
    ApiConflictResponse({
      description:
        '`MEMORY_CHANGED`: load it again. `MEMORY_TEMPLATE_NOT_ACTIVE`: it is switched off. `MEMORY_DISABLED`',
    }),
  );
}

export function ApiSetMemorySignatureDocs() {
  return applyDecorators(
    ApiMemoryOwnerRoute(
      'Show the engraving of the ring on its memory',
      'The sound wave or the fingerprint. Off at first. Everybody who can open the memory sees it then, so say that before a fingerprint is shown. Can be repeated.',
    ),
    ApiSuccessResponse({ type: MemoryContentDto }),
    NOT_FOUND(),
    ApiConflictResponse({
      description:
        '`MEMORY_NO_SIGNATURE`: the ring has none, or it is not drawn yet. `MEMORY_DISABLED`',
    }),
  );
}

const PIN_CONFLICT = () =>
  ApiConflictResponse({
    description:
      '`MEMORY_NOT_ACTIVE`: the rings are not handed over yet. `MEMORY_DISABLED`',
  });

export function ApiSetMemoryPinDocs() {
  return applyDecorators(
    ApiMemoryOwnerRoute(
      'Share a memory: set or change its PIN',
      'Everybody who is looking has to type the new one. Also while the link is locked after wrong PINs: the new PIN works at once.',
    ),
    ApiSuccessResponse({ type: MemoryCardDto }),
    ApiBadRequestResponse({ description: 'The PIN has 4 to 6 digits' }),
    NOT_FOUND(),
    PIN_CONFLICT(),
  );
}

export function ApiRemoveMemoryPinDocs() {
  return applyDecorators(
    ApiMemoryOwnerRoute(
      'Stop sharing a memory',
      'Only the buyer can open it then. Can be repeated.',
    ),
    ApiSuccessResponse({ type: MemoryCardDto }),
    NOT_FOUND(),
    PIN_CONFLICT(),
  );
}
