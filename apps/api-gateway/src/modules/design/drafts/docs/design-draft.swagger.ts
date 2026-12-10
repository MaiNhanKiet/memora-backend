import { applyDecorators } from '@nestjs/common';
import {
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  DuplicateDesignDraftResponseDto,
  GetDesignDraftResponseDto,
} from '../dto';

const GUEST_HEADER_DOC = ApiHeader({
  name: 'X-Guest-Session',
  required: false,
  description: 'IAM guest session token when not authenticated with Bearer JWT',
});

export function ApiGetDesignDraftDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[DESIG-007] Get design draft details',
      description:
        'Retrieves full configuration and estimated price of an owned ring design draft.',
    }),
    GUEST_HEADER_DOC,
    ApiParam({
      name: 'draftId',
      description: 'UUID of the target design draft',
      example: 'd1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c',
    }),
    ApiSuccessResponse({
      type: GetDesignDraftResponseDto,
      status: 200,
      description: 'Design draft details retrieved successfully',
    }),
    ApiResponse({ status: 400, description: 'Missing actor identity' }),
    ApiResponse({
      status: 403,
      description: 'Forbidden: not owner of this draft',
    }),
    ApiResponse({ status: 404, description: 'Draft not found' }),
  );
}

export function ApiDuplicateDesignDraftDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[DESIG-008] Duplicate design draft into active cart',
      description:
        'Duplicates an existing design draft into the actor active cart and recalculates real-time price.',
    }),
    GUEST_HEADER_DOC,
    ApiHeader({
      name: 'Idempotency-Key',
      required: false,
      description:
        'UUID generated once per duplicate action and reused on retry',
    }),
    ApiParam({
      name: 'draftId',
      description: 'UUID of the design draft to duplicate',
      example: 'd1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c',
    }),
    ApiSuccessResponse({
      type: DuplicateDesignDraftResponseDto,
      status: 201,
      description: 'Draft duplicated successfully into cart',
    }),
    ApiResponse({ status: 400, description: 'Missing actor identity' }),
    ApiResponse({ status: 404, description: 'Source draft not found' }),
    ApiResponse({
      status: 409,
      description:
        'The source draft changed or is no longer available. Guest cart: CART_CLAIM_IN_PROGRESS when the guest session is being moved by POST /cart/claim-guest (retry after it finishes); CART_ALREADY_CLAIMED when the guest cart was already moved to an account (sign in and use the account cart).',
    }),
  );
}
