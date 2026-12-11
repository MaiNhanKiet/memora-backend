import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  CANCELLATION_STAGES,
  DELIVERY_ZONE_CODES,
  PRICING_RULE_MISSING,
  REDELIVERY_REASONS,
  type ActivatePricingRuleRequest,
  type ArchivePricingRuleRequest,
  type CreatePricingRuleRequest,
  type DeletePricingRuleRequest,
  type DeletePricingRuleResponse,
  type GetActiveFeeRequest,
  type GetActiveFeeResponse,
  type ListPricingRulesRequest,
  type ListPricingRulesResponse,
  type PricingRuleResponse,
} from '@app/contracts';
import { parseJsonRecord, toPricingRuleResponse } from './pricing.mapper';
import {
  PRICING_REPOSITORY,
  SCOPED_FEE_RULE_TYPES,
  type PricingRepository,
  type ScopedFeeRuleType,
} from './pricing.repository';

/** PR-05: the approved scope values of each fee rule type. */
const SCOPES: Record<ScopedFeeRuleType, readonly string[]> = {
  DELIVERY_FEE: DELIVERY_ZONE_CODES,
  CANCELLATION_FEE: CANCELLATION_STAGES,
  REDELIVERY_FEE: REDELIVERY_REASONS,
};

export const PRICING_RULE_STATUSES = ['DRAFT', 'ACTIVE', 'ARCHIVED'] as const;

function isScopedFeeType(ruleType: string): ruleType is ScopedFeeRuleType {
  return (SCOPED_FEE_RULE_TYPES as readonly string[]).includes(ruleType);
}

/** PR-06: a fee rule config is exactly `{ base_fee }`, a non-negative whole VND amount. */
function readBaseFee(config: unknown): number | undefined {
  if (!config || typeof config !== 'object' || Array.isArray(config))
    return undefined;
  const entries = Object.entries(config);
  const fee = (config as Record<string, unknown>).base_fee;
  return entries.length === 1 &&
    typeof fee === 'number' &&
    Number.isSafeInteger(fee) &&
    fee >= 0
    ? fee
    : undefined;
}

function scopeOf(
  ruleType: ScopedFeeRuleType,
  rule: {
    deliveryZoneCode?: string;
    cancellationStage?: string;
    redeliveryReason?: string;
  },
): string | undefined {
  return {
    DELIVERY_FEE: rule.deliveryZoneCode,
    CANCELLATION_FEE: rule.cancellationStage,
    REDELIVERY_FEE: rule.redeliveryReason,
  }[ruleType];
}

@Injectable()
export class ListPricingRulesUseCase {
  constructor(
    @Inject(PRICING_REPOSITORY)
    private readonly repository: PricingRepository,
  ) {}

  async execute(
    request: ListPricingRulesRequest,
  ): Promise<ListPricingRulesResponse> {
    if (
      request.status &&
      !(PRICING_RULE_STATUSES as readonly string[]).includes(request.status)
    )
      throw new BadRequestException('Invalid pricing rule status');
    const limit = request.limit && request.limit > 0 ? request.limit : 20;
    const offset = request.offset && request.offset >= 0 ? request.offset : 0;

    const { rules, total } = await this.repository.findPricingRules({
      ruleType: request.ruleType,
      status: request.status,
      limit,
      offset,
    });

    return {
      rules: rules.map((r) => toPricingRuleResponse(r)),
      total,
    };
  }
}

@Injectable()
export class CreatePricingRuleUseCase {
  constructor(
    @Inject(PRICING_REPOSITORY)
    private readonly repository: PricingRepository,
  ) {}

  async execute(
    request: CreatePricingRuleRequest,
  ): Promise<PricingRuleResponse> {
    if (isScopedFeeType(request.ruleType)) {
      const scope = scopeOf(request.ruleType, request);
      if (!scope || !SCOPES[request.ruleType].includes(scope))
        throw new BadRequestException(
          `PRICING_RULE_SCOPE_INVALID: ${request.ruleType} accepts ${SCOPES[request.ruleType].join(', ')}`,
        );
      if (readBaseFee(parseJsonRecord(request.configJson)) === undefined)
        throw new BadRequestException(
          'PRICING_RULE_CONFIG_INVALID: config must be { base_fee: <non-negative whole VND> }',
        );
    }
    const latestVersion =
      await this.repository.getLatestVersionNoForPricingRule(
        request.ruleType,
        request.code,
      );

    const created = await this.repository.createPricingRule({
      ruleType: request.ruleType,
      code: request.code,
      name: request.name,
      templateVariantId: request.templateVariantId,
      resizeDirection: request.resizeDirection,
      deliveryZoneCode: request.deliveryZoneCode,
      cancellationStage: request.cancellationStage,
      redeliveryReason: request.redeliveryReason,
      configJson: parseJsonRecord(request.configJson),
      versionNo: latestVersion + 1,
      status: 'DRAFT',
      effectiveFrom: request.effectiveFrom
        ? new Date(request.effectiveFrom)
        : undefined,
      effectiveTo: request.effectiveTo
        ? new Date(request.effectiveTo)
        : undefined,
      createdByUserId: request.createdByUserId,
    });

    return toPricingRuleResponse(created);
  }
}

@Injectable()
export class ActivatePricingRuleUseCase {
  constructor(
    @Inject(PRICING_REPOSITORY)
    private readonly repository: PricingRepository,
  ) {}

  async execute(
    request: ActivatePricingRuleRequest,
  ): Promise<PricingRuleResponse> {
    try {
      const activated = await this.repository.activatePricingRule(
        request.ruleId,
        request.approvedByUserId,
        request.expectedActiveRuleId || undefined,
      );
      return toPricingRuleResponse(activated);
    } catch (error) {
      if (error instanceof Error) {
        if (error.message === 'PRICING_RULE_NOT_FOUND') {
          throw new NotFoundException(
            `Pricing rule ${request.ruleId} not found`,
          );
        }
        if (error.message === 'PRICING_RULE_NOT_DRAFT') {
          throw new UnprocessableEntityException(
            'Only DRAFT pricing rules can be activated',
          );
        }
      }
      throw error;
    }
  }
}

@Injectable()
export class DeletePricingRuleUseCase {
  constructor(
    @Inject(PRICING_REPOSITORY)
    private readonly repository: PricingRepository,
  ) {}

  /** PR-07: only a DRAFT rule can be deleted; a draft is never referenced by a quote. */
  async execute({
    ruleId,
  }: DeletePricingRuleRequest): Promise<DeletePricingRuleResponse> {
    if (!isUUID(ruleId)) throw new BadRequestException('Invalid rule id');
    const id = ruleId.toLowerCase();
    try {
      await this.repository.deleteDraftPricingRule(id);
    } catch (error) {
      if (error instanceof Error && error.message === 'PRICING_RULE_NOT_FOUND')
        throw new NotFoundException(`Pricing rule ${id} not found`);
      if (error instanceof Error && error.message === 'PRICING_RULE_NOT_DRAFT')
        throw new ConflictException('PRICING_RULE_NOT_DRAFT');
      throw error;
    }
    return { ruleId: id };
  }
}

@Injectable()
export class ArchivePricingRuleUseCase {
  constructor(
    @Inject(PRICING_REPOSITORY)
    private readonly repository: PricingRepository,
  ) {}

  /**
   * PR-08: stop the ACTIVE rule with no replacement. A fee flow of that scope is then blocked
   * (PRICING_RULE_MISSING); a resize of that variant and direction has no fee.
   */
  async execute(
    request: ArchivePricingRuleRequest,
  ): Promise<PricingRuleResponse> {
    if (!isUUID(request.ruleId) || !isUUID(request.expectedActiveRuleId))
      throw new BadRequestException('Invalid rule id');
    try {
      return toPricingRuleResponse(
        await this.repository.archivePricingRule(
          request.ruleId.toLowerCase(),
          request.archivedByUserId,
          request.expectedActiveRuleId.toLowerCase(),
        ),
      );
    } catch (error) {
      if (error instanceof Error && error.message === 'PRICING_RULE_NOT_FOUND')
        throw new NotFoundException(`Pricing rule ${request.ruleId} not found`);
      throw error;
    }
  }
}

@Injectable()
export class GetActiveFeeUseCase {
  constructor(
    @Inject(PRICING_REPOSITORY)
    private readonly repository: PricingRepository,
  ) {}

  /** The fee of the ACTIVE rule of one scope; missing: 409 PRICING_RULE_MISSING:<type>:<scope>. */
  async execute({
    ruleType,
    scope,
  }: GetActiveFeeRequest): Promise<GetActiveFeeResponse> {
    if (!isScopedFeeType(ruleType) || !SCOPES[ruleType].includes(scope))
      throw new BadRequestException('Invalid fee rule type or scope');
    const rule = await this.repository.findActiveScopedRule(ruleType, scope);
    const amount = rule ? readBaseFee(rule.configJson) : undefined;
    if (!rule || amount === undefined)
      throw new ConflictException(
        `${PRICING_RULE_MISSING}:${ruleType}:${scope}`,
      );
    return {
      pricingRuleId: rule.id,
      code: rule.code,
      versionNo: rule.versionNo,
      amount,
    };
  }
}
