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
import { DepositDto } from '../../../ordering/payments/dto/order-payment.dto';
import {
  ClaimableRingDto,
  ClaimDto,
  ClaimPickupCodeDto,
  OwnClaimListItemDto,
} from '../dto/claims.response.dto';

const STATE_CHANGED =
  '`CLAIM_STATE_CHANGED`: the claim is at another step now, load it again.';
const INVALID = () =>
  ApiBadRequestResponse({
    description: 'Not valid. `CLAIM_DATA_INVALID` with `details`',
  });
const NOT_FOUND = () =>
  ApiNotFoundResponse({
    description: '`CLAIM_NOT_FOUND`: also for a claim of somebody else',
  });
const UNAVAILABLE = () =>
  ApiServiceUnavailableResponse({
    description:
      '`SETTINGS_UNAVAILABLE`, `ASSET_STORAGE_UNAVAILABLE`. Send it again: a step that was saved is not done twice.',
  });

function ApiAccountRoute(summary: string, description: string) {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({ summary, description: `Needs an account. ${description}` }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse({
      description: '`CLAIM_CUSTOMER_ONLY`: a staff account',
    }),
  );
}

function ApiClaimantRoute(summary: string, description: string) {
  return applyDecorators(
    ApiOperation({
      summary,
      description: `The person who made the claim: signed in, or a guest with a verified phone or email. ${description}`,
    }),
    ApiForbiddenResponse({
      description: '`CLAIM_CUSTOMER_ONLY`: a staff account',
    }),
  );
}

export function ApiListClaimableRingsDocs() {
  return applyDecorators(
    ApiAccountRoute(
      'The rings a claim can be made for',
      'Every ring of a completed order of this account.',
    ),
    ApiSuccessResponse({ type: ClaimableRingDto, isArray: true }),
  );
}

export function ApiCreateClaimDocs() {
  return applyDecorators(
    ApiAccountRoute(
      'Ask for a warranty, a service, an exchange or a return',
      'One open claim for a ring. Also after the end of the warranty. A person without an account makes a claim at the store.',
    ),
    ApiSuccessResponse({ type: ClaimDto, status: 201 }),
    INVALID(),
    ApiNotFoundResponse({
      description: '`CLAIM_RING_NOT_FOUND`: also for a ring of somebody else',
    }),
    ApiConflictResponse({
      description:
        '`CLAIM_ALREADY_OPEN`, `CLAIM_RING_NOT_DELIVERED`, `CLAIM_RING_REFUNDED`',
    }),
    UNAVAILABLE(),
  );
}

export function ApiListOwnClaimsDocs() {
  return applyDecorators(
    ApiClaimantRoute('The claims of this person', 'Newest first.'),
    ApiSuccessResponse({
      type: OwnClaimListItemDto,
      isArray: true,
      paginated: true,
    }),
  );
}

export function ApiGetOwnClaimDocs() {
  return applyDecorators(
    ApiClaimantRoute(
      'One claim',
      '`actions` says what the person can do now, `proposal` what the store offers and what it costs.',
    ),
    ApiSuccessResponse({ type: ClaimDto }),
    NOT_FOUND(),
    UNAVAILABLE(),
  );
}

export function ApiSendClaimInfoDocs() {
  return applyDecorators(
    ApiClaimantRoute(
      'Answer what the store asked',
      'Only in NEEDS_INFO. Text, pictures or both; a guest sends text only. Repeated: the same answer.',
    ),
    ApiSuccessResponse({ type: ClaimDto }),
    INVALID(),
    NOT_FOUND(),
    ApiConflictResponse({
      description: `\`CLAIM_TOO_MANY_PICTURES\`. ${STATE_CHANGED}`,
    }),
    UNAVAILABLE(),
  );
}

export function ApiAnswerOwnProposalDocs() {
  return applyDecorators(
    ApiClaimantRoute(
      'Accept or decline what the store proposes',
      'Only in WAITING_CONFIRMATION. After a yes the price never changes. After a no the store looks at it again. Money back is answered by the buyer only, also when somebody else sent the claim. Repeated: the same answer.',
    ),
    ApiForbiddenResponse({
      description:
        '`CLAIM_OWNER_DECIDES`: the store proposes money back, and only the buyer answers. `CLAIM_CUSTOMER_ONLY`',
    }),
    ApiSuccessResponse({ type: ClaimDto }),
    INVALID(),
    NOT_FOUND(),
    ApiConflictResponse({
      description: `\`CLAIM_PRICE_CHANGED\`: the price list changed. \`details\` has \`CURRENT_AMOUNT_VND\` with the new amount in \`message\`; show it and ask again. \`ORDER_REFUND_OPEN\`, \`ORDER_REFUND_TOO_MUCH\`: the store has to look at the refund first. ${STATE_CHANGED}`,
    }),
    UNAVAILABLE(),
  );
}

export function ApiPayClaimFeeDocs() {
  return applyDecorators(
    ApiClaimantRoute(
      'The QR code of the fee',
      'Only when the ring is ready and the work costs something (`actions` has PAY_FEE). The same one until it closes; then a new one for the same amount.',
    ),
    ApiSuccessResponse({ type: DepositDto, status: 201 }),
    ApiBadRequestResponse({
      description:
        'The body is not valid. `PAYMENT_REDIRECT_URL_NOT_ALLOWED`: an app address that is not in MOBILE_REDIRECT_URIS.',
    }),
    NOT_FOUND(),
    ApiConflictResponse({
      description:
        '`CLAIM_FEE_NOT_OPEN`: nothing is to be paid now, or it is paid already. Load the claim again.',
    }),
    ApiServiceUnavailableResponse({
      description:
        '`PAYMENT_UNAVAILABLE`: PayOS does not answer, try again. `SETTINGS_UNAVAILABLE`.',
    }),
  );
}

function ApiPickupCodeRoute(summary: string, description: string) {
  return applyDecorators(
    ApiClaimantRoute(summary, description),
    ApiSuccessResponse({ type: ClaimPickupCodeDto }),
    NOT_FOUND(),
    ApiConflictResponse({
      description:
        '`CLAIM_FEE_NOT_PAID`: pay first. `CLAIM_NO_PICKUP_CODE`: the ring is not ready, it was handed over, or it is a free service at the counter.',
    }),
    ApiServiceUnavailableResponse({
      description: '`CLAIM_PICKUP_CODE_UNAVAILABLE`, `SETTINGS_UNAVAILABLE`',
    }),
  );
}

export function ApiGetPickupCodeDocs() {
  return ApiPickupCodeRoute(
    'The code to get the ring with',
    'The one that is valid now (`actions` has SHOW_PICKUP_CODE). One is made when there is none, so load it again when `expiresAt` is over.',
  );
}

export function ApiRenewPickupCodeDocs() {
  return ApiPickupCodeRoute(
    'Another code to get the ring with',
    'The one before it ends at once: for a code somebody else has seen.',
  );
}

export function ApiCancelClaimDocs() {
  return applyDecorators(
    ApiClaimantRoute(
      'Take a claim back',
      'Only while the store does not have the ring. Repeated: the same answer.',
    ),
    ApiSuccessResponse({ type: ClaimDto }),
    INVALID(),
    NOT_FOUND(),
    ApiConflictResponse({ description: STATE_CHANGED }),
    UNAVAILABLE(),
  );
}
