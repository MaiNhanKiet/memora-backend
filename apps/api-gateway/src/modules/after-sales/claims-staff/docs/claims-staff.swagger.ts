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
import { DepositDto } from '../../../ordering/payments/dto/order-payment.dto';
import { EmailCodeChallengeDto } from '../../../iam/guest-identity/dto/response/guest-identity.response.dto';
import {
  ClaimEventDto,
  ClaimStageCountsDto,
  RingLookupDto,
  StaffClaimDto,
  StaffClaimListItemDto,
} from '../dto/claims-staff.response.dto';

const STATE_CHANGED =
  '`CLAIM_STATE_CHANGED`: the claim is at another step now, load it again.';
const INVALID = (more = '') =>
  ApiBadRequestResponse({
    description: `Not valid. \`CLAIM_DATA_INVALID\` with \`details\`. ${more}`,
  });
const NOT_FOUND = () =>
  ApiNotFoundResponse({ description: '`CLAIM_NOT_FOUND`' });
const WRONG_CODE = () =>
  ApiNotFoundResponse({
    description:
      '`CLAIM_PICKUP_CODE_INVALID`: wrong, replaced, used, expired, or of another claim. `CLAIM_NOT_FOUND`.',
  });
const LOCKED = () =>
  ApiTooManyRequestsResponse({
    description:
      '`CLAIM_PICKUP_CODE_LOCKED`: ten wrong codes from this account. Wait 15 minutes.',
  });
const UNAVAILABLE = (more = '') =>
  ApiServiceUnavailableResponse({
    description: `\`SETTINGS_UNAVAILABLE\`, \`ASSET_STORAGE_UNAVAILABLE\`${more}. Send it again: a step that was saved is not done twice.`,
  });

function ApiStaffRoute(
  summary: string,
  description: string,
  forbidden?: string,
) {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({
      summary,
      description: `Requires \`claim.intake\`. ${description}`,
    }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse({ description: forbidden }),
  );
}

/** A step only a Manager takes once the claim was handed over. */
function ApiDecisionRoute(
  summary: string,
  description: string,
  forbidden = '',
) {
  return applyDecorators(
    ApiStaffRoute(
      summary,
      `${description} After an escalation it also needs \`claim.manage\`. Repeated: the same answer.`,
      `\`CLAIM_NEEDS_MANAGER\`: the claim was handed to a Manager${forbidden}`,
    ),
    ApiSuccessResponse({ type: StaffClaimDto }),
    INVALID(),
    NOT_FOUND(),
    UNAVAILABLE(', `CLAIM_IDENTITY_UNAVAILABLE`'),
  );
}

export function ApiLookUpRingDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'Find a ring by the number engraved in it',
      'With what is still under warranty and its earlier claims. A number that was replaced is found as well: `currentSerialNo` has the new one.',
    ),
    ApiSuccessResponse({ type: RingLookupDto }),
    INVALID(),
    ApiNotFoundResponse({ description: '`CLAIM_RING_NOT_FOUND`' }),
    UNAVAILABLE(),
  );
}

export function ApiSendRequesterCodeDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'Email a code to the person at the counter',
      'The person reads it to the staff, for `requester` of `POST /admin/claims`. It works once and only for the staff member who asked for it.',
    ),
    ApiSuccessResponse({ type: EmailCodeChallengeDto }),
    ApiBadRequestResponse({ description: 'The email is not valid' }),
    ApiTooManyRequestsResponse({
      description: 'Too many codes for this email. Wait a minute.',
    }),
    ApiServiceUnavailableResponse({ description: 'The email cannot be sent' }),
  );
}

export function ApiCreateCounterClaimDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'Make a claim for the person at the counter',
      'With `received` the claim starts at UNDER_REVIEW, without it at SUBMITTED. Everything else is checked before the code is used. The claim then belongs to the person with this email: their account, or a guest.',
      '`GUEST_PROFILE_LOCKED`: the account or guest with this email is locked',
    ),
    ApiSuccessResponse({ type: StaffClaimDto, status: 201 }),
    INVALID('`EMAIL_CODE_INVALID`: wrong, used or expired.'),
    ApiNotFoundResponse({ description: '`CLAIM_RING_NOT_FOUND`' }),
    ApiPreconditionFailedResponse({
      description:
        '`CLAIM_RELATION_REQUIRED`: the person is not the buyer. The code is used up: send a new one and fill in `relation`.',
    }),
    ApiConflictResponse({
      description:
        '`SERIAL_REPLACED`: `details` has `CURRENT_SERIAL_NO` with the new number in `message`. `CLAIM_ALREADY_OPEN`, `CLAIM_RING_NOT_DELIVERED`, `CLAIM_RING_REFUNDED`. `GUEST_PROFILE_CHANGED`: send a new code.',
    }),
    UNAVAILABLE(', `CLAIM_IDENTITY_UNAVAILABLE`'),
  );
}

export function ApiListClaimsDocs() {
  return applyDecorators(
    ApiStaffRoute('All claims', 'Newest first.'),
    ApiSuccessResponse({
      type: StaffClaimListItemDto,
      isArray: true,
      paginated: true,
    }),
  );
}

export function ApiCountClaimsDocs() {
  return applyDecorators(
    ApiStaffRoute('How many claims are at each step', ''),
    ApiSuccessResponse({ type: ClaimStageCountsDto }),
  );
}

export function ApiGetClaimDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'One claim with everything a decision needs',
      '`services`, `metal` and `stones` have the prices of now.',
    ),
    ApiSuccessResponse({ type: StaffClaimDto }),
    NOT_FOUND(),
    UNAVAILABLE(),
  );
}

export function ApiListClaimEventsDocs() {
  return applyDecorators(
    ApiStaffRoute('Who did what, the oldest first', ''),
    ApiSuccessResponse({ type: ClaimEventDto, isArray: true }),
    NOT_FOUND(),
  );
}

export function ApiTriageClaimDocs() {
  return applyDecorators(
    ApiDecisionRoute(
      'Ask for information, ask for the ring, or say no',
      'The customer is told. With the ring in the store there is no REJECT: propose RETURN_AS_IS.',
    ),
    ApiConflictResponse({ description: STATE_CHANGED }),
  );
}

export function ApiTakeRingDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'The store takes the ring',
      'Also after an escalation. An agreed plan stays and is confirmed next; a proposal without an answer becomes `lastProposal`. Repeated: the same answer.',
    ),
    ApiSuccessResponse({ type: StaffClaimDto }),
    INVALID(),
    NOT_FOUND(),
    ApiConflictResponse({
      description: `\`CLAIM_TOO_MANY_PICTURES\`. ${STATE_CHANGED}`,
    }),
    UNAVAILABLE(),
  );
}

export function ApiProposeResolutionDocs() {
  return applyDecorators(
    ApiDecisionRoute(
      'Propose what is done and what it costs',
      'The server takes the prices from the price list and from Pricing. Again, also after a yes: it takes the place of the first one and the customer is asked again. A ring that is READY_FOR_HANDOVER gets another plan only when the store lost it or broke it: EXCHANGE or REFUND with `storeFault`. EXCHANGE and REFUND always need `claim.manage`. Money back is agreed by the buyer, also when somebody else brought the ring: then write the answer down with `POST .../consent`. After a yes to EXCHANGE the old ring is written off and the work starts by itself, after a yes to REFUND the refund of the order is open.',
      ', or only a Manager proposes this. `CLAIM_OWNER_DECIDES`: `customerAgreed` for a REFUND of a claim that the buyer did not send',
    ),
    ApiConflictResponse({
      description: `\`RETURN_NOT_POSSIBLE\`: sent too late for money back, see \`refundOffer\`. \`CLAIM_EXCHANGE_NOT_POSSIBLE\`: neither the ring nor work done on it was under warranty when the claim was sent, no repair of this claim was stopped, and \`storeFault\` is not set. Neither needs a warranty with \`storeFault\`. \`ORDER_REFUND_TOO_MUCH\`: \`details\` has \`REFUND_LIMIT_VND\` with the most in \`message\`. \`ORDER_REFUND_SOURCE_INVALID\`. \`ORDER_REFUND_OPEN\`: the order has a refund that is not finished; only when the buyer agrees at once. \`CLAIM_RING_WRITTEN_OFF\`: the old ring is gone, only EXCHANGE and REFUND are left. \`CLAIM_SERVICE_NOT_POSSIBLE\`: \`details\` has one entry for each service, with \`SERVICE_NOT_ACTIVE\`, \`COVERAGE_OTHER_TYPE\`, \`WARRANTY_ENDED\`, \`SERVICE_NOT_DONE_BEFORE\` or \`SERVICE_WARRANTY_ENDED\`, or only \`CLAIM_FEE_PAID_BEFORE\`: this claim takes no second fee. \`MATERIAL_PRICE_MISSING\`: \`details\` has the metal or the stones without a price. \`CLAIM_RING_NOT_IN_STORE\`: take the ring first. ${STATE_CHANGED}`,
    }),
  );
}

export function ApiRecordAnswerDocs() {
  return applyDecorators(
    ApiDecisionRoute(
      'Write down what the customer said in the store',
      'Only in WAITING_CONFIRMATION. For a REFUND it is what the buyer said, also when somebody else sent the claim.',
    ),
    ApiConflictResponse({
      description: `\`CLAIM_PRICE_CHANGED\`: \`details\` has \`CURRENT_AMOUNT_VND\` with the new amount in \`message\`; ask the customer again. \`ORDER_REFUND_OPEN\`: the order has another refund that is not finished; finish it first. \`ORDER_REFUND_TOO_MUCH\`: another refund was paid meanwhile, propose again. ${STATE_CHANGED}`,
    }),
  );
}

export function ApiConfirmPlanDocs() {
  return applyDecorators(
    ApiDecisionRoute(
      'The ring was looked at and the agreed plan stays right',
      'For a plan the customer agreed to before the store had the ring. Another plan: propose again.',
    ),
    ApiConflictResponse({ description: STATE_CHANGED }),
  );
}

export function ApiEscalateClaimDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'Hand a claim to a Manager',
      'From then on only a Manager decides. Once for a claim. Repeated: the same answer.',
    ),
    ApiSuccessResponse({ type: StaffClaimDto }),
    INVALID(),
    NOT_FOUND(),
    ApiConflictResponse({ description: STATE_CHANGED }),
    UNAVAILABLE(),
  );
}

export function ApiHandBackDocs() {
  return applyDecorators(
    ApiDecisionRoute(
      'Give the ring back',
      'With `code`, which is used up; only a free service at the counter goes without. The claim is CLOSED. When it was not saved, the page of the customer shows a new code.',
    ),
    ApiPreconditionFailedResponse({
      description:
        '`CLAIM_PICKUP_CODE_REQUIRED`: scan the code of the customer',
    }),
    ApiConflictResponse({
      description: `\`CLAIM_FEE_NOT_PAID\`. ${STATE_CHANGED}`,
    }),
    WRONG_CODE(),
    LOCKED(),
    UNAVAILABLE(
      ', `CLAIM_IDENTITY_UNAVAILABLE`, `CLAIM_PICKUP_CODE_UNAVAILABLE`: nothing is handed over',
    ),
  );
}

export function ApiCheckPickupCodeDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'The claim of a scanned code',
      'Changes nothing. Compare the ring, then use the same code for the hand-over.',
    ),
    ApiSuccessResponse({ type: StaffClaimDto }),
    INVALID(),
    WRONG_CODE(),
    LOCKED(),
    UNAVAILABLE(', `CLAIM_PICKUP_CODE_UNAVAILABLE`'),
  );
}

export function ApiShowFeeQrDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'The QR code of the fee, at the counter',
      'The same one the customer has on their own page.',
    ),
    ApiSuccessResponse({ type: DepositDto, status: 201 }),
    INVALID('`PAYMENT_REDIRECT_URL_NOT_ALLOWED`.'),
    NOT_FOUND(),
    ApiConflictResponse({
      description:
        '`CLAIM_FEE_NOT_OPEN`: nothing is to be paid now, or it is paid already',
    }),
    ApiServiceUnavailableResponse({
      description:
        '`PAYMENT_UNAVAILABLE`: PayOS does not answer, try again. `SETTINGS_UNAVAILABLE`.',
    }),
  );
}

export function ApiStopRepairDocs() {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({
      summary: 'The repair, or the new ring, cannot be made',
      description:
        'Requires `claim.manage`. While the Jeweler has not finished: the work order is CANCELLED, the parts that are held go back, and the claim waits for another proposal, which the customer has to agree to. After an EXCHANGE the old ring stays written off: `proposals` has only EXCHANGE and REFUND. Repeated: the same answer.',
    }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse(),
    ApiSuccessResponse({ type: StaffClaimDto }),
    INVALID(),
    NOT_FOUND(),
    ApiPreconditionFailedResponse({
      description:
        '`CLAIM_PARTS_NOT_DECIDED`: `issuedParts` is not exactly what the Jeweler has; `details` names each part, `field` is its `allocationId`',
    }),
    ApiConflictResponse({ description: STATE_CHANGED }),
    UNAVAILABLE(),
  );
}
