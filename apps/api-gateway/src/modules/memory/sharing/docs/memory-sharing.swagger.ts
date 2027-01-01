import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConsumes,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiServiceUnavailableResponse,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { SharedMemoryDto } from '../../cards/dto/memory-cards.response.dto';
import { MemoryUnlockDto, RingScanDto } from '../dto/memory-sharing.dto';

const SHARE_AWAY = () =>
  ApiServiceUnavailableResponse({ description: '`MEMORY_SHARE_UNAVAILABLE`' });
const UNLOCK_HEADER = () =>
  ApiHeader({
    name: 'X-Memory-Unlock',
    required: true,
    description: '`unlockToken` of the unlock call',
  });
const SCAN_OVER = () =>
  ApiNotFoundResponse({
    description:
      '`AR_SCAN_SESSION_NOT_FOUND`: scan the ring again. Also when the memory is not shared any more.',
  });

function ApiUnlockRoute(summary: string, description: string) {
  return applyDecorators(
    ApiOperation({
      summary,
      description: `Without an account. ${description}`,
    }),
    ApiSuccessResponse({ type: MemoryUnlockDto }),
    ApiBadRequestResponse({ description: 'The PIN has 4 to 6 digits' }),
    ApiForbiddenResponse({
      description:
        '`MEMORY_PIN_WRONG` with the tries that are left in `details`; `MEMORY_PIN_LOCKED` with the minutes: too many wrong ones, for everybody and for 15 minutes',
    }),
    ApiTooManyRequestsResponse({ description: 'More than 10 a minute' }),
    SHARE_AWAY(),
  );
}

export function ApiUnlockSharedMemoryDocs() {
  return applyDecorators(
    ApiUnlockRoute(
      'Open a shared memory with its PIN',
      'Gives a view session of 15 minutes.',
    ),
    ApiNotFoundResponse({
      description:
        '`MEMORY_NOT_SHARED`: the same answer for a memory without a PIN, one that is not handed over or switched off, and an unknown id',
    }),
  );
}

export function ApiGetSharedMemoryDocs() {
  return applyDecorators(
    ApiOperation({
      summary: 'What is in a shared memory',
      description:
        'Without an account, with the session of the unlock call. The links of the files end after ten minutes.',
    }),
    UNLOCK_HEADER(),
    ApiSuccessResponse({ type: SharedMemoryDto }),
    ApiForbiddenResponse({
      description:
        '`MEMORY_UNLOCK_REQUIRED`: no session, or the PIN was changed or removed since',
    }),
    SHARE_AWAY(),
  );
}

export function ApiScanRingDocs() {
  return applyDecorators(
    ApiOperation({
      summary: 'Recognise a ring with the camera',
      description:
        'Without an account. One frame of the camera is compared with the sound waves of the rings whose memory is shared; rings without a sound wave are opened with the link. A match gives a `scanToken`, and the PIN is still needed. The frame is not stored. Send one frame at a time, about one a second.',
    }),
    ApiConsumes('multipart/form-data'),
    ApiBody({
      schema: {
        type: 'object',
        required: ['frame'],
        properties: {
          frame: {
            type: 'string',
            format: 'binary',
            description: 'JPEG or PNG, at most 3 MB',
          },
        },
      },
    }),
    ApiSuccessResponse({ type: RingScanDto }),
    ApiBadRequestResponse({
      description:
        '`AR_FRAME_INVALID`: no file, or no JPEG or PNG. `AR_FRAME_TOO_LARGE`, `AR_FRAME_UNREADABLE`',
    }),
    ApiPayloadTooLargeResponse({ description: 'More than 3 MB' }),
    ApiTooManyRequestsResponse({ description: 'More than 90 a minute' }),
    ApiServiceUnavailableResponse({
      description: '`AR_SCAN_UNAVAILABLE`, `MEMORY_SHARE_UNAVAILABLE`',
    }),
  );
}

export function ApiUnlockScannedMemoryDocs() {
  return applyDecorators(
    ApiUnlockRoute(
      'Open the memory of a scanned ring with its PIN',
      'As with the link; the wrong tries are counted together.',
    ),
    SCAN_OVER(),
  );
}

export function ApiGetScannedMemoryDocs() {
  return applyDecorators(
    ApiOperation({
      summary: 'What is in the memory of a scanned ring',
      description: 'Without an account, with the session of the unlock call.',
    }),
    UNLOCK_HEADER(),
    ApiSuccessResponse({ type: SharedMemoryDto }),
    ApiForbiddenResponse({ description: '`MEMORY_UNLOCK_REQUIRED`' }),
    SCAN_OVER(),
    SHARE_AWAY(),
  );
}
