import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Validate,
  ValidateIf,
  ValidatorConstraint,
  type ValidationArguments,
  type ValidatorConstraintInterface,
} from 'class-validator';

export {
  CANCELLATION_STAGES,
  DELIVERY_ZONE_CODES,
  REDELIVERY_REASONS,
} from '@app/contracts';
import {
  CANCELLATION_STAGES,
  DELIVERY_ZONE_CODES,
  REDELIVERY_REASONS,
} from '@app/contracts';

/**
 * Same values as the `pricing.pricing_rules.rule_type` CHECK constraint, which is also what
 * the Commerce calculator reads (RESIZE_FEE drives the price estimate).
 */
export const PRICING_RULE_TYPES = [
  'RESIZE_FEE',
  'DELIVERY_FEE',
  'CANCELLATION_FEE',
  'REDELIVERY_FEE',
] as const;

/** Keys the Commerce calculator reads from a RESIZE_FEE `config`. */
const RESIZE_FEE_CONFIG_KEYS = [
  'base_fee',
  'fixedFee',
  'fee_per_unit_delta',
  'feePerStep',
] as const;

function isResizeFeeConfig(config: unknown): boolean {
  if (typeof config !== 'object' || config === null || Array.isArray(config)) {
    return false;
  }
  const entries = Object.entries(config);
  return (
    entries.length > 0 &&
    entries.every(
      ([key, value]) =>
        (RESIZE_FEE_CONFIG_KEYS as readonly string[]).includes(key) &&
        typeof value === 'number' &&
        Number.isFinite(value) &&
        value >= 0,
    )
  );
}

/** PR-06: DELIVERY_FEE, CANCELLATION_FEE and REDELIVERY_FEE take exactly `{ base_fee }`. */
function isBaseFeeConfig(config: unknown): boolean {
  if (typeof config !== 'object' || config === null || Array.isArray(config))
    return false;
  const entries = Object.entries(config);
  return (
    entries.length === 1 &&
    entries[0][0] === 'base_fee' &&
    typeof entries[0][1] === 'number' &&
    Number.isSafeInteger(entries[0][1]) &&
    entries[0][1] >= 0
  );
}

@ValidatorConstraint({ name: 'feeRuleConfig', async: false })
class FeeRuleConfigConstraint implements ValidatorConstraintInterface {
  validate(config: unknown, args: ValidationArguments): boolean {
    const body = args.object as { ruleType?: string };
    return body.ruleType === 'RESIZE_FEE' || isBaseFeeConfig(config);
  }

  defaultMessage(): string {
    return 'config for DELIVERY_FEE, CANCELLATION_FEE and REDELIVERY_FEE must be { base_fee: <non-negative whole VND> }';
  }
}

@ValidatorConstraint({ name: 'resizeFeeConfig', async: false })
class ResizeFeeConfigConstraint implements ValidatorConstraintInterface {
  validate(config: unknown, args: ValidationArguments): boolean {
    const body = args.object as { ruleType?: string };
    return body.ruleType !== 'RESIZE_FEE' || isResizeFeeConfig(config);
  }

  defaultMessage(): string {
    return 'config for RESIZE_FEE must only use non-negative numbers under base_fee, fixedFee, fee_per_unit_delta or feePerStep';
  }
}

export class CreatePricingRuleBodyDto {
  @ApiProperty({
    description: 'Rule category',
    enum: [...PRICING_RULE_TYPES],
    example: 'RESIZE_FEE',
  })
  @IsString()
  @IsIn(PRICING_RULE_TYPES)
  ruleType!: string;

  @ApiProperty({
    description: 'Unique rule code',
    example: 'PR-RS-UP-18KW',
    maxLength: 80,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  code!: string;

  @ApiProperty({
    description: 'Human-readable rule name',
    example: 'Resize Up 18K White Gold Surcharge',
    maxLength: 255,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name!: string;

  @ApiPropertyOptional({
    description: 'Template variant ID. Required when ruleType is RESIZE_FEE',
    example: '11111111-1111-1111-1111-111111111111',
  })
  @ValidateIf(
    (body: CreatePricingRuleBodyDto) =>
      body.ruleType === 'RESIZE_FEE' || body.templateVariantId !== undefined,
  )
  @IsUUID()
  templateVariantId?: string;

  @ApiPropertyOptional({
    description: 'Resize direction. Required when ruleType is RESIZE_FEE',
    enum: ['UP', 'DOWN'],
    example: 'UP',
  })
  @ValidateIf(
    (body: CreatePricingRuleBodyDto) =>
      body.ruleType === 'RESIZE_FEE' || body.resizeDirection !== undefined,
  )
  @IsIn(['UP', 'DOWN'])
  resizeDirection?: string;

  @ApiPropertyOptional({
    description:
      'Delivery zone code. Required when ruleType is DELIVERY_FEE. STORE_AREA = the whole delivery area.',
    enum: DELIVERY_ZONE_CODES,
    example: 'STORE_AREA',
  })
  @ValidateIf(
    (body: CreatePricingRuleBodyDto) =>
      body.ruleType === 'DELIVERY_FEE' || body.deliveryZoneCode !== undefined,
  )
  @IsIn(DELIVERY_ZONE_CODES)
  deliveryZoneCode?: string;

  @ApiPropertyOptional({
    description:
      'Cancellation stage. Required when ruleType is CANCELLATION_FEE. BEFORE_PRODUCTION_LOCK: request after P1, before the Production Lock. IN_PRODUCTION: after the Lock, not READY_FOR_HANDOVER yet. READY_FOR_HANDOVER: finished, awaiting handover (also an unclaimed order).',
    enum: CANCELLATION_STAGES,
    example: 'IN_PRODUCTION',
  })
  @ValidateIf(
    (body: CreatePricingRuleBodyDto) =>
      body.ruleType === 'CANCELLATION_FEE' ||
      body.cancellationStage !== undefined,
  )
  @IsIn(CANCELLATION_STAGES)
  cancellationStage?: string;

  @ApiPropertyOptional({
    description:
      "Redelivery reason. Required when ruleType is REDELIVERY_FEE. Matches the Manager's redelivery decision: CUSTOMER_AT_FAULT, NO_CUSTOMER_FAULT (Store or shipper), MEMORA_FAULT (confirmed MEMORA-fault failure).",
    enum: REDELIVERY_REASONS,
    example: 'CUSTOMER_AT_FAULT',
  })
  @ValidateIf(
    (body: CreatePricingRuleBodyDto) =>
      body.ruleType === 'REDELIVERY_FEE' || body.redeliveryReason !== undefined,
  )
  @IsIn(REDELIVERY_REASONS)
  redeliveryReason?: string;

  @ApiPropertyOptional({
    description:
      'Rule calculation payload, required. RESIZE_FEE: non-negative numbers under base_fee (fixed part) and fee_per_unit_delta (per size step); fixedFee and feePerStep are accepted aliases. DELIVERY_FEE, CANCELLATION_FEE, REDELIVERY_FEE: exactly { base_fee: <non-negative whole VND> } (0 = free). Other keys are rejected.',
    example: { base_fee: 200000, fee_per_unit_delta: 50000 },
  })
  @IsObject()
  @Validate(ResizeFeeConfigConstraint)
  @Validate(FeeRuleConfigConstraint)
  config?: Record<string, unknown>;

  @ApiPropertyOptional({
    description: 'ISO-8601 string when rule becomes effective',
    example: '2026-11-15T00:00:00.000Z',
  })
  @IsOptional()
  @IsString()
  effectiveFrom?: string;

  @ApiPropertyOptional({
    description: 'ISO-8601 string when rule expires',
    example: '2027-11-15T00:00:00.000Z',
  })
  @IsOptional()
  @IsString()
  effectiveTo?: string;
}
