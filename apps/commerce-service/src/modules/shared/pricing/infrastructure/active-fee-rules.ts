import { ConflictException } from '@nestjs/common';
import { PRICING_RULE_MISSING } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';

export type ScopedFeeRuleType =
  'DELIVERY_FEE' | 'CANCELLATION_FEE' | 'REDELIVERY_FEE';

const SCOPE_COLUMN = {
  DELIVERY_FEE: 'delivery_zone_code',
  CANCELLATION_FEE: 'cancellation_stage',
  REDELIVERY_FEE: 'redelivery_reason',
} as const;

export interface ActiveFeeRule {
  readonly id: string;
  readonly code: string;
  readonly versionNo: number;
  readonly amount: number;
}

/** A fee rule config is exactly `{ base_fee }`, a non-negative whole VND amount. */
export function baseFeeOf(config: unknown): number | undefined {
  if (!config || typeof config !== 'object' || Array.isArray(config))
    return undefined;
  const fee = (config as Record<string, unknown>).base_fee;
  return Object.keys(config).length === 1 &&
    typeof fee === 'number' &&
    Number.isSafeInteger(fee) &&
    fee >= 0
    ? fee
    : undefined;
}

/**
 * Pricing rules (Kiệt, 2026-12-11): the ACTIVE rule of one scope, read in the caller's
 * transaction so the amount and rule id are frozen with the write that uses them.
 */
export async function readActiveFeeRule(
  db: Pick<Prisma.TransactionClient, 'pricing_rules'>,
  ruleType: ScopedFeeRuleType,
  scope: string,
): Promise<ActiveFeeRule | undefined> {
  const row = await db.pricing_rules.findFirst({
    where: {
      rule_type: ruleType,
      status: 'ACTIVE',
      [SCOPE_COLUMN[ruleType]]: scope,
    },
    select: { id: true, code: true, version_no: true, config_json: true },
  });
  const amount = row ? baseFeeOf(row.config_json) : undefined;
  return row && amount !== undefined
    ? { id: row.id, code: row.code, versionNo: row.version_no, amount }
    : undefined;
}

/** As readActiveFeeRule; a missing (or malformed) rule is 409 PRICING_RULE_MISSING:<type>:<scope>. */
export async function requireActiveFeeRule(
  db: Pick<Prisma.TransactionClient, 'pricing_rules'>,
  ruleType: ScopedFeeRuleType,
  scope: string,
): Promise<ActiveFeeRule> {
  const rule = await readActiveFeeRule(db, ruleType, scope);
  if (!rule)
    throw new ConflictException(`${PRICING_RULE_MISSING}:${ruleType}:${scope}`);
  return rule;
}
