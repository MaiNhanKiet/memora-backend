import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiPreconditionFailedResponse,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { EngravingSourceDto } from '../dto/engraving-sources.dto';
import { EngravingWaveDto } from '../dto/engraving-wave.dto';

function ApiSourceRoute(summary: string, description: string) {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({
      summary,
      description: `Requires \`source.manage\`. ${description}`,
    }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse({
      description:
        'The permission is missing. `DESIGN_CUSTOMER_ONLY`: a staff account has no sources.',
    }),
    ApiServiceUnavailableResponse(),
  );
}

const invalidBody = () =>
  ApiBadRequestResponse({ description: 'The body is not valid' });

const notFound = () =>
  ApiNotFoundResponse({
    description:
      '`ENGRAVING_SOURCE_NOT_FOUND`: also for a source of somebody else',
  });

const storageDown = (result: string) =>
  ApiServiceUnavailableResponse({
    description: `\`ASSET_STORAGE_UNAVAILABLE\`: the file storage does not answer. ${result}`,
  });

const storageOrWorkerDown = (result: string) =>
  ApiServiceUnavailableResponse({
    description: `\`ASSET_STORAGE_UNAVAILABLE\`: the file storage does not answer. \`PROCESSING_WORKER_UNAVAILABLE\`: the audio worker does not. ${result}`,
  });

export function ApiListEngravingSourcesDocs() {
  return applyDecorators(
    ApiSourceRoute(
      'My SRC: the recordings I can engrave',
      'Newest first, without the deleted ones. All of them in one answer.',
    ),
    ApiSuccessResponse({ type: EngravingSourceDto, isArray: true }),
    ApiBadRequestResponse({ description: 'A filter is not valid' }),
  );
}

export function ApiCreateEngravingSourceDocs() {
  return applyDecorators(
    ApiSourceRoute(
      'Keep an uploaded recording as a source',
      'Show the consent text first. The time of the consent is the one of the server. The recording is cleaned first, which can take up to a minute. The same file again answers the same source.',
    ),
    ApiSuccessResponse({ type: EngravingSourceDto, status: 201 }),
    invalidBody(),
    ApiConflictResponse({
      description: '`ENGRAVING_SOURCE_LIMIT_REACHED`: at most 100 sources',
    }),
    ApiPreconditionFailedResponse({
      description:
        '`CONSENT_VERSION_OUTDATED`: the policy changed, show the new one and ask again. `ENGRAVING_ASSET_NOT_USABLE`: not an AUDIO file of this customer, or its upload was not finished.',
    }),
    ApiUnprocessableEntityResponse({
      description:
        '`ENGRAVING_AUDIO_UNREADABLE`: not a recording. `ENGRAVING_AUDIO_DURATION`: not 3 to 30 seconds long. `ENGRAVING_AUDIO_SILENT`: nothing to hear. The uploaded file is deleted; upload another one.',
    }),
    storageOrWorkerDown('Nothing was saved; the same call can be repeated.'),
  );
}

export function ApiDrawEngravingWaveDocs() {
  return applyDecorators(
    ApiSourceRoute(
      'Three seconds of a recording as they will be engraved',
      'The same recording, style and start always give the same drawing.',
    ),
    ApiSuccessResponse({ type: EngravingWaveDto }),
    ApiBadRequestResponse({
      description: 'The style or the start is not valid',
    }),
    ApiNotFoundResponse({
      description:
        '`ENGRAVING_SOURCE_NOT_FOUND`: also for a source of somebody else, a deleted one and a fingerprint',
    }),
    ApiPreconditionFailedResponse({
      description:
        '`ENGRAVING_SOURCE_NOT_READY`: the recording was never cleaned; upload it again',
    }),
    ApiUnprocessableEntityResponse({
      description:
        '`ENGRAVING_SEGMENT_OUT_OF_RANGE`: the part ends after the recording. `ENGRAVING_AUDIO_SILENT`: nothing to hear in these three seconds.',
    }),
    storageOrWorkerDown('Call it again.'),
  );
}

export function ApiRenameEngravingSourceDocs() {
  return applyDecorators(
    ApiSourceRoute('Rename a source', 'Its designs show the new name.'),
    ApiSuccessResponse({ type: EngravingSourceDto }),
    invalidBody(),
    notFound(),
  );
}

export function ApiDeleteEngravingSourceDocs() {
  return applyDecorators(
    ApiSourceRoute(
      'Delete a source and its files',
      'For good. Designs that use it get the issue `ENGRAVING_SOURCE_DELETED`. Again: 204.',
    ),
    ApiNoContentResponse(),
    notFound(),
    ApiConflictResponse({
      description:
        '`ENGRAVING_SOURCE_IN_USE`: a ring of an order that is not over yet is engraved with it',
    }),
    storageDown('The source is still there; call it again.'),
  );
}
