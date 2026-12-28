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
import { ASSET_UPLOAD_RULES, UPLOADABLE_ASSET_TYPES } from '@app/contracts';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { AssetUploadDto, AssetUrlDto } from '../dto/asset.dto';

const RULES = UPLOADABLE_ASSET_TYPES.map((type) => {
  const { mimeTypes, maxBytes, permission } = ASSET_UPLOAD_RULES[type];
  return `- \`${type}\`: ${Object.keys(mimeTypes).join(', ')}; at most ${maxBytes / 1024 / 1024} MB; ${permission === undefined ? 'any signed-in user' : `requires \`${permission}\``}`;
}).join('\n');

const storageUnavailable = () =>
  ApiServiceUnavailableResponse({
    description:
      'ASSET_STORAGE_UNAVAILABLE: file storage is not configured or does not answer',
  });

export function ApiCreateAssetUpload() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: 'Get a link to upload one file',
      description: `Creates the file record and returns a link. The client then sends the file to that link itself. The link accepts only the type and size given here.\n\n${RULES}\n\nFingerprints come only from the store device and artwork only from the system.`,
    }),
    ApiSuccessResponse({ type: AssetUploadDto, status: 201 }),
    ApiBadRequestResponse({
      description:
        'Unknown type, a file type or size that is not allowed, or a file type that is always private',
    }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse({
      description: 'The permission of this file type is missing',
    }),
    storageUnavailable(),
  );
}

export function ApiGetAssetUrl() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: 'Get a link to open one file',
      description:
        'A public file, or a file the caller uploaded. Other private files are opened through the API of their order, claim or memory.',
    }),
    ApiSuccessResponse({ type: AssetUrlDto }),
    ApiUnauthorizedResponse(),
    ApiNotFoundResponse({
      description:
        'ASSET_NOT_FOUND: no such file, or not a file the caller may open here',
    }),
    ApiConflictResponse({
      description: 'ASSET_NOT_UPLOADED: the file was never sent',
    }),
    storageUnavailable(),
  );
}
