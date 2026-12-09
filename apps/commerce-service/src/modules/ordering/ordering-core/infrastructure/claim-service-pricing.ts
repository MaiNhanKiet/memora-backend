import { ConflictException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Prisma } from '../../../../../generated/prisma/client';
import type { ClaimExecutionContext } from '@app/contracts';

const FIXED_PRICES = new Set([
  'STANDARD_POLISHING',
  'RESIZE',
  'STONE_SETTING_REPAIR',
]);

export const isOpenQuote = (status: string) =>
  status === 'ISSUED' || status === 'ACCEPTED';

export function claimServicePriceCode(
  service: string | null | undefined,
): string {
  if (service === 'STANDARD_POLISHING') return 'SERVICE_POLISH';
  if (service === 'STONE_SETTING_REPAIR') return 'SERVICE_STONE_TIGHTEN';
  return 'SERVICE_' + service;
}

export interface ServiceQuoteLinePlan {
  readonly code: string;
  readonly description: string;
  readonly quantity: number;
  readonly unitAmount: Prisma.Decimal;
  readonly amount: Prisma.Decimal;
  readonly priceVersionId?: string;
  readonly priceSource: 'PRICE_VERSION' | 'MANUAL';
}

export interface ServiceQuotePlan {
  readonly lines: readonly ServiceQuoteLinePlan[];
  readonly total: Prisma.Decimal;
}

export interface CurrentServiceQuote {
  readonly id: string;
  readonly status: string;
  readonly version_no: number;
  readonly total_amount: Prisma.Decimal;
}

/**
 * The only place that prices a claim service quote. ISSUE/REVISE and the
 * preview both call it, so what is previewed is what is written.
 */
export async function planServiceQuote(
  tx: Pick<Prisma.TransactionClient, 'price_versions'>,
  context: ClaimExecutionContext,
  commandQuantity: number | undefined,
  now: Date,
): Promise<ServiceQuotePlan> {
  if (!context.serviceCode)
    throw new ConflictException('An approved service is required');
  const fixed = FIXED_PRICES.has(context.serviceCode);
  const price = fixed
    ? await tx.price_versions.findFirst({
        where: {
          status: 'ACTIVE',
          currency: 'VND',
          price_items: {
            code: claimServicePriceCode(context.serviceCode),
            status: 'ACTIVE',
            price_type: 'SERVICE',
          },
          AND: [
            {
              OR: [{ effective_from: null }, { effective_from: { lte: now } }],
            },
            { OR: [{ effective_to: null }, { effective_to: { gt: now } }] },
          ],
        },
      })
    : undefined;
  const unit = fixed
    ? price?.amount
    : context.approvedAmount === undefined
      ? undefined
      : new Prisma.Decimal(context.approvedAmount);
  if (!unit?.gt(0))
    throw new ConflictException('The approved service price is unavailable');
  const quantity =
    context.serviceCode === 'STONE_SETTING_REPAIR' ? (commandQuantity ?? 1) : 1;
  if (
    context.serviceCode !== 'STONE_SETTING_REPAIR' &&
    commandQuantity !== undefined &&
    commandQuantity !== 1
  ) {
    throw new ConflictException(
      'This service does not allow a variable quantity',
    );
  }
  const supplement =
    context.serviceCode === 'RESIZE' && context.approvedAmount
      ? new Prisma.Decimal(context.approvedAmount)
      : undefined;
  const baseAmount = unit.mul(quantity);
  const lines: ServiceQuoteLinePlan[] = [
    {
      code: fixed
        ? claimServicePriceCode(context.serviceCode)
        : context.serviceCode,
      description: context.serviceCode,
      quantity,
      unitAmount: unit,
      amount: baseAmount,
      priceVersionId: price?.id,
      priceSource: price ? 'PRICE_VERSION' : 'MANUAL',
    },
  ];
  if (supplement) {
    lines.push({
      code: 'RESIZE_MATERIAL',
      description: 'RESIZE_MATERIAL',
      quantity: 1,
      unitAmount: supplement,
      amount: supplement,
      priceSource: 'MANUAL',
    });
  }
  return { lines, total: baseAmount.plus(supplement ?? 0) };
}

/** Same checks for the write path and the preview. */
export function assertQuoteActionAllowed(
  action: 'ISSUE' | 'REVISE',
  current: CurrentServiceQuote | null,
  expectedQuoteId: string | undefined,
) {
  if (action === 'ISSUE' && current && isOpenQuote(current.status)) {
    throw new ConflictException('The service claim already has an open quote');
  }
  if (action === 'REVISE' && (!current || current.id !== expectedQuoteId)) {
    throw new ConflictException('The current service quote has changed');
  }
}

type MoneyRow = {
  readonly id: string;
  readonly status: string;
  readonly amount: Prisma.Decimal;
};

/** Service fee ledger facts that decide credit, amount due and surplus. */
export interface ServiceQuoteMoneyState {
  readonly netCredit: Prisma.Decimal;
  readonly paid: readonly MoneyRow[];
  readonly refunds: readonly MoneyRow[];
  readonly pending: readonly MoneyRow[];
}

/** Short digest of everything that decides the preview result. */
export function serviceQuotePreviewToken(
  context: Pick<
    ClaimExecutionContext,
    'claimId' | 'decisionEventId' | 'decisionVersion'
  >,
  plan: ServiceQuotePlan,
  current: Pick<CurrentServiceQuote, 'id' | 'version_no' | 'status'> | null,
  money: ServiceQuoteMoneyState,
) {
  return createHash('sha256')
    .update(
      JSON.stringify({
        claim: context.claimId,
        decision: context.decisionEventId,
        decisionVersion: context.decisionVersion ?? null,
        lines: plan.lines.map((line) => [
          line.code,
          line.quantity,
          line.unitAmount.toString(),
          line.amount.toString(),
          line.priceVersionId ?? null,
        ]),
        total: plan.total.toString(),
        current: current
          ? [current.id, current.version_no, current.status]
          : null,
        credit: money.netCredit.toString(),
        paid: money.paid.map((row) => [row.id, row.amount.toString()]),
        refunds: money.refunds.map((row) => [
          row.id,
          row.status,
          row.amount.toString(),
        ]),
        pending: money.pending.map((row) => [
          row.id,
          row.status,
          row.amount.toString(),
        ]),
      }),
    )
    .digest('hex')
    .slice(0, 16);
}
