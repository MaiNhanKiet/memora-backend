import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiPreconditionFailedResponse,
  ApiServiceUnavailableResponse,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { DesignDto } from '../../designs/dto/designs.response.dto';
import { BlankGenerationDto, ShapeTalkDto } from '../dto/blanks.response.dto';

function ApiBlankRoute(
  summary: string,
  description: string,
  { notFound = '', unavailable = '' } = {},
) {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({
      summary,
      description: `Requires a signed-in customer. ${description}`,
    }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse({
      description:
        '`DESIGN_CUSTOMER_ONLY`: only a signed-in customer has designs',
    }),
    ApiNotFoundResponse({
      description: `\`DESIGN_NOT_FOUND\`: also for a design of somebody else. ${notFound}`,
    }),
    ApiServiceUnavailableResponse({ description: unavailable }),
  );
}

const SETTINGS = '`SETTINGS_UNAVAILABLE`: the limits could not be read.';
const NO_AI = '`AI_BLANK_UNAVAILABLE`: this server has no AI.';
const TRY_AGAIN = '`AI_BLANK_TRY_AGAIN`: the AI does not answer now.';
const NOT_FOR_DESIGN =
  '`BLANK_NOT_FOR_DESIGN`: a Preset, or a Custom ring with a blank of the store.';

export function ApiGetShapeTalkDocs() {
  return applyDecorators(
    ApiBlankRoute(
      'The talk about the shape of a Custom ring',
      'With the finished blanks and how many more can be made. Kept for 7 days after the last message; the blanks stay.',
      { unavailable: SETTINGS },
    ),
    ApiSuccessResponse({ type: ShapeTalkDto }),
  );
}

export function ApiSendShapeMessageDocs() {
  return applyDecorators(
    ApiBlankRoute(
      'Describe the shape of a Custom ring',
      'A message, picked options, or both. Only the shape: size, material, stones and engravings have their own steps.',
      { unavailable: `${NO_AI} ${TRY_AGAIN} ${SETTINGS}` },
    ),
    ApiSuccessResponse({ type: ShapeTalkDto }),
    ApiBadRequestResponse({
      description:
        'The body is not valid. `BLANK_DATA_INVALID`: nothing was said, or an answer fits no question.',
    }),
    ApiConflictResponse({
      description:
        '`BLANK_TALK_BUSY`: other messages came first, this one was not saved. `DESIGN_ORDERED`.',
    }),
    ApiPreconditionFailedResponse({
      description: `${NOT_FOR_DESIGN} \`BLANK_SHAPE_REFUSED\`: the AI declined the description.`,
    }),
    ApiTooManyRequestsResponse(),
  );
}

export function ApiStartBlankGenerationDocs() {
  return applyDecorators(
    ApiBlankRoute(
      'Make a blank with AI',
      'From the `meshyPrompt` of the talk. Takes some minutes and goes on when the page is closed. While one is running the answer is that one. An attempt that fails for a technical reason does not count.',
      { unavailable: `${NO_AI} ${TRY_AGAIN} ${SETTINGS}` },
    ),
    ApiSuccessResponse({ type: BlankGenerationDto, status: 202 }),
    ApiBadRequestResponse({ description: 'The body is not valid' }),
    ApiConflictResponse({
      description:
        '`AI_GENERATION_DESIGN_LIMIT_REACHED`. `AI_GENERATION_DAILY_LIMIT_REACHED`. `DESIGN_ORDERED`.',
    }),
    ApiPreconditionFailedResponse({
      description: `\`BLANK_NOT_READY\`: the talk is not READY. ${NOT_FOR_DESIGN} \`BLANK_REFERENCE_NOT_USABLE\`: not a jpg or png this customer uploaded.`,
    }),
    ApiTooManyRequestsResponse(),
  );
}

export function ApiGetBlankGenerationDocs() {
  return applyDecorators(
    ApiBlankRoute(
      'The running or the last blank of a design',
      'Ask every few seconds while RUNNING. After SUCCEEDED read the design again: its `glb`, `glbScale` and `updatedAt` have changed.',
      {
        notFound: '`BLANK_GENERATION_NOT_FOUND`: none in the last 7 days.',
        unavailable: NO_AI,
      },
    ),
    ApiSuccessResponse({ type: BlankGenerationDto }),
  );
}

export function ApiSelectBlankVersionDocs() {
  return applyDecorators(
    ApiBlankRoute(
      'Use an earlier blank again',
      'Clears `glbScale` and takes the design out of the cart. The blank in use: nothing changes.',
      { notFound: '`BLANK_VERSION_NOT_FOUND`: not a blank of this design.' },
    ),
    ApiSuccessResponse({ type: DesignDto }),
    ApiConflictResponse({ description: '`DESIGN_ORDERED`' }),
    ApiPreconditionFailedResponse({ description: NOT_FOR_DESIGN }),
  );
}
