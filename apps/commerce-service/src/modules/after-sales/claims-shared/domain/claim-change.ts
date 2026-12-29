import type {
  ClaimCoverage,
  ClaimProposalKind,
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

export interface NewProposal {
  readonly resolution: ClaimProposalKind;
  readonly note: string;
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

/** Working days of all services. */
export function daysOf(
  lines: readonly Pick<StoredLine, 'durationDays'>[],
): number {
  return lines.reduce((sum, { durationDays }) => sum + durationDays, 0);
}

export function lineTotal({
  quantity,
  unitPriceVnd,
  materialFeeVnd,
}: Pick<NewLine, 'quantity' | 'unitPriceVnd' | 'materialFeeVnd'>): bigint {
  return unitPriceVnd * BigInt(quantity) + materialFeeVnd;
}
