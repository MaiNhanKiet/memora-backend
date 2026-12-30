import type {
  ClaimCoverage,
  ClaimResolution,
  ClaimState,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import type { Refusal } from '../../../shared/refusal';
import type { ClaimAction, StoredLine, UsedStone } from './stored-claim';

export interface NewLine {
  readonly serviceId: string;
  readonly serviceName: string;
  readonly coverage: ClaimCoverage;
  readonly quantity: number;
  readonly unitPriceVnd: bigint;
  readonly materialFeeVnd: bigint;
  readonly note?: string;
  readonly metalGrams?: string;
  readonly stones: readonly UsedStone[];
}

export interface MoneyBack {
  readonly amountVnd: bigint;
  /** The payment whose account gets it. Absent: the last one of the order. */
  readonly sourcePaymentId?: string;
  readonly isNotRepairable: boolean;
  /** The part of the amount that is the fee of a repair. Only when the store lost the ring. */
  readonly feeBackVnd?: bigint;
}

/** What a plan has besides its services. There is no column for it: it comes from the audit log. */
export interface PlanDetails {
  /** Of an EXCHANGE: working days to make the ring again. */
  readonly days?: number;
  /** Of an EXCHANGE or a REFUND: the store lost the ring or broke it. */
  readonly isStoreFault?: boolean;
  /** Of a REFUND. */
  readonly refund?: MoneyBack;
}

export interface NewProposal extends PlanDetails {
  readonly resolution: ClaimResolution;
  readonly note: string;
  /** Empty when nothing is repaired. */
  readonly lines: readonly NewLine[];
}

export interface ClaimEventEntry {
  readonly action: ClaimAction;
  readonly facts?: Prisma.InputJsonObject;
}

/**
 * What one step does to a claim. Fields that are not named stay, but a proposal that nobody agreed to and
 * that does not wait for an answer any more is taken off the claim: the audit log keeps it.
 */
export interface ClaimChange {
  readonly status: ClaimState;
  /** One for each thing that happened, in this order. */
  readonly events: readonly ClaimEventEntry[];
  /** Until when the store must act. Null: it does not have to. */
  readonly dueAt: Date | null;
  readonly received?: { readonly condition: string; readonly byUserId: string };
  readonly proposal?: NewProposal;
  /** Null takes the agreement back. */
  readonly acceptedAt?: Date | null;
  /** New labour prices, by line id. */
  readonly unitPrices?: ReadonlyMap<string, bigint>;
  readonly rejectNote?: string;
  readonly newPictureIds?: readonly string[];
  /** The old ring is written off and the parts of the new one are held, or the refund is opened. */
  readonly starts?: 'EXCHANGE' | 'REFUND';
  /** An agreed exchange that waited is off: what is held for it is free again. */
  readonly freesParts?: boolean;
  /** The ring gets the number it was made again with. */
  readonly isRenumbered?: boolean;
  /**
   * The store lost the ring after the work was done: that plan is off, and so are the number the ring got and
   * its fee. The audit log keeps what was paid.
   */
  readonly undoesPlan?: boolean;
  /** Saved, and then answered with this refusal. */
  readonly refusal?: Refusal;
}

/** The amount of a claim is the sum of its lines. */
export function amountOf(
  lines: readonly Pick<
    NewLine,
    'quantity' | 'unitPriceVnd' | 'materialFeeVnd'
  >[],
): bigint {
  return lines.reduce((sum, line) => sum + lineTotal(line), 0n);
}

/** What the customer pays for a proposal, or gets back. */
export function amountOfProposal({
  lines,
  refund,
}: Pick<NewProposal, 'lines' | 'refund'>): bigint {
  return refund?.amountVnd ?? amountOf(lines);
}

/** Working days of all services, or to make the ring again. */
export function daysOf({
  days,
  lines,
}: Pick<PlanDetails, 'days'> & {
  readonly lines: readonly Pick<StoredLine, 'durationDays'>[];
}): number {
  return days ?? lines.reduce((sum, { durationDays }) => sum + durationDays, 0);
}

export function lineTotal({
  quantity,
  unitPriceVnd,
  materialFeeVnd,
}: Pick<NewLine, 'quantity' | 'unitPriceVnd' | 'materialFeeVnd'>): bigint {
  return unitPriceVnd * BigInt(quantity) + materialFeeVnd;
}
