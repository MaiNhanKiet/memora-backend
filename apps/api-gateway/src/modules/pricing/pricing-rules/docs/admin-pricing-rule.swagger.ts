import { applyDecorators } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { PricingRuleListResponseDto, PricingRuleResponseDto } from '../dto';

const bearer = ApiBearerAuth('bearer');
const unauthorized = ApiResponse({
  status: 401,
  description: 'Missing or invalid access token',
});
const forbidden = ApiResponse({
  status: 403,
  description: 'Caller lacks the required permission or ownership',
});
const notFound = (res: string) =>
  ApiResponse({
    status: 404,
    description: `${res} not found`,
  });

export function ApiListPricingRulesDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[PRICI-008] List Pricing Rules',
      description:
        'Requires permission PRICING_MANAGE. Returns matrix rules for resize, delivery, cancellation, and rush orders.',
    }),
    bearer,
    ApiSuccessResponse({
      type: PricingRuleListResponseDto,
      status: 200,
      description: 'List of pricing rules retrieved successfully.',
    }),
    unauthorized,
    forbidden,
  );
}

export function ApiCreatePricingRuleDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[PRICI-009] Create Pricing Rule',
      description:
        'Requires permission PRICING_MANAGE. Creates a new DRAFT pricing rule with JSON configuration payload.',
    }),
    bearer,
    ApiSuccessResponse({
      type: PricingRuleResponseDto,
      status: 201,
      description: 'Pricing rule created successfully in DRAFT status.',
    }),
    ApiResponse({
      status: 409,
      description: 'Pricing rule with given code already exists.',
    }),
    unauthorized,
    forbidden,
  );
}

export function ApiDeletePricingRuleDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[PR-07] Delete a DRAFT pricing rule',
      description:
        'Requires permission PRICING_MANAGE. Only a DRAFT rule can be deleted (a draft is never used by a quote). 409 PRICING_RULE_NOT_DRAFT otherwise.',
    }),
    bearer,
    ApiParam({ name: 'ruleId', type: 'string', format: 'uuid' }),
    ApiResponse({ status: 204, description: 'Draft deleted' }),
    ApiResponse({ status: 409, description: 'PRICING_RULE_NOT_DRAFT' }),
    notFound('Pricing rule'),
    unauthorized,
    forbidden,
  );
}

export function ApiArchivePricingRuleDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[PR-08] Stop an ACTIVE pricing rule without a replacement',
      description:
        'Requires permission PRICING_MANAGE. ACTIVE -> ARCHIVED (effectiveTo = now). For DELIVERY_FEE, CANCELLATION_FEE and REDELIVERY_FEE the scope then has no rule, so the flows that charge it answer 409 PRICING_RULE_MISSING:<ruleType>:<scope> until a new rule is activated. For RESIZE_FEE that variant and direction has no resize fee.',
    }),
    bearer,
    ApiParam({ name: 'ruleId', type: 'string', format: 'uuid' }),
    ApiSuccessResponse({
      type: PricingRuleResponseDto,
      status: 200,
      description: 'The archived rule',
    }),
    ApiResponse({
      status: 409,
      description:
        'ACTIVE_RULE_CHANGED:<current active id or NONE>: the rule is no longer ACTIVE or expectedActiveRuleId differs',
    }),
    notFound('Pricing rule'),
    unauthorized,
    forbidden,
  );
}

export function ApiActivatePricingRuleDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[PRICI-010] Activate Pricing Rule',
      description:
        'Requires permission PRICING_MANAGE. Transitions a pricing rule from DRAFT to ACTIVE.',
    }),
    bearer,
    ApiParam({
      name: 'ruleId',
      description: 'UUID of the pricing rule to activate',
      type: 'string',
      format: 'uuid',
    }),
    ApiSuccessResponse({
      type: PricingRuleResponseDto,
      status: 200,
      description: 'Pricing rule activated successfully.',
    }),
    ApiResponse({
      status: 409,
      description:
        'ACTIVE_RULE_CHANGED:<currentActiveRuleId or NONE> when expectedActiveRuleId no longer matches the active rule of the same scope.',
    }),
    notFound('Pricing rule'),
    unauthorized,
    forbidden,
  );
}
