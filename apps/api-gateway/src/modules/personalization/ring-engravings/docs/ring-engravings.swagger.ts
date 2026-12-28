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
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { RingEngravingsDto } from '../dto/ring-engravings.response.dto';

function ApiEngravingRoute(summary: string, description: string) {
  return applyDecorators(
    ApiOperation({ summary, description }),
    ApiSuccessResponse({ type: RingEngravingsDto }),
    ApiBadRequestResponse({ description: 'The path or the body is not valid' }),
    ApiServiceUnavailableResponse(),
  );
}

function ApiCustomerRoute(summary: string, description: string) {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiEngravingRoute(summary, `Requires \`order.create\`. ${description}`),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse({
      description:
        'The permission is missing. `DESIGN_CUSTOMER_ONLY`: a staff account has no rings.',
    }),
  );
}

const ringNotFound = (more = '') =>
  ApiNotFoundResponse({
    description: `\`ORDER_NOT_FOUND\`: also for an order of somebody else. \`ORDER_RING_NOT_FOUND\`. ${more}`,
  });

const LOCKED =
  '`ORDER_NOT_PROCESSING`: the deposit is not paid, or the order is ready or over.';
const NOT_OPEN = `${LOCKED} \`RING_ENGRAVING_NOT_A_FINGERPRINT\`: text and sound wave are locked by the deposit. \`RING_ENGRAVING_CONFIRMED\`: the confirmation is final.`;
const NO_ENGRAVING =
  '`RING_ENGRAVING_NOT_FOUND`: nothing is engraved in this zone.';

export function ApiGetRingEngravingsDocs() {
  return applyDecorators(
    ApiEngravingRoute(
      'The engravings of an ordered ring, and what to do for them',
      'A signed-in customer or a guest with a verified phone.',
    ),
    ApiForbiddenResponse({
      description: '`ORDER_CUSTOMER_ONLY`: a guest without a verified phone',
    }),
    ringNotFound(),
  );
}

export function ApiUseRingEngravingSourceDocs() {
  return applyDecorators(
    ApiCustomerRoute(
      'Engrave a print of the account',
      'It is drawn at once with the frame and size of the design, and waits for the confirmation. The same print again: the same answer.',
    ),
    ringNotFound(
      `${NO_ENGRAVING} \`ENGRAVING_SOURCE_NOT_FOUND\`: also for a source of somebody else, a deleted one and a recording.`,
    ),
    ApiConflictResponse({
      description: `${NOT_OPEN} \`RING_ENGRAVING_CHANGED\`: the print was deleted at the same time.`,
    }),
    ApiPreconditionFailedResponse({
      description:
        '`ENGRAVING_SOURCE_NOT_READY`: this print was never cleaned; take a new one',
    }),
    ApiUnprocessableEntityResponse({
      description:
        '`ENGRAVING_PRINT_UNUSABLE`: too little of the finger for the frame, or the engraving is too small for its lines. Choose another print or come to the store.',
    }),
    ApiServiceUnavailableResponse({
      description:
        '`PROCESSING_WORKER_UNAVAILABLE`, `ASSET_STORAGE_UNAVAILABLE`. Nothing has changed; call it again.',
    }),
  );
}

export function ApiConfirmRingEngravingsDocs() {
  return applyDecorators(
    ApiCustomerRoute(
      'Confirm all engravings of a ring',
      'Once and final. Again with the same token: the same answer.',
    ),
    ringNotFound(),
    ApiConflictResponse({
      description: `\`RING_ENGRAVING_CHANGED\`: not what the customer saw; show the engravings again. ${LOCKED}`,
    }),
    ApiPreconditionFailedResponse({
      description:
        '`RING_ENGRAVING_CONTENT_MISSING`: a print is missing or was not drawn yet',
    }),
  );
}

export function ApiRetakeRingEngravingDocs() {
  return applyDecorators(
    ApiCustomerRoute(
      'Take the print out of an engraving again',
      'It then waits for another one, from the store or the account. The print stays a source of the account.',
    ),
    ringNotFound(NO_ENGRAVING),
    ApiConflictResponse({ description: NOT_OPEN }),
  );
}
