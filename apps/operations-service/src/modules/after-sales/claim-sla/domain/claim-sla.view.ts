import type { ClaimSla } from '@app/contracts';
import {
  isClaimSlaMilestone,
  isTerminalStatus,
  type ClaimSlaMilestone as MilestoneCode,
} from './claim-sla.policy';

/** The stored columns the read model needs. */
export interface SlaMilestoneRow {
  readonly milestone: string;
  readonly startedAt: Date;
  readonly dueAt: Date;
  readonly metAt?: Date | null | undefined;
  readonly overdueAt?: Date | null | undefined;
  readonly pausedAt?: Date | null | undefined;
  readonly pauseReason?: string | null | undefined;
}

const ORDER: readonly MilestoneCode[] = [
  'TRIAGE',
  'DECISION',
  'INSPECTION',
  'QUOTE',
  'COMPLETION',
];

/** Open = unmet. A finished claim never reports overdue or paused, whatever is left unmet. */
export function toClaimSla(
  rows: readonly SlaMilestoneRow[],
  claimStatus: string,
): ClaimSla {
  const closed = isTerminalStatus(claimStatus);
  const milestones = rows
    .filter((row) => isClaimSlaMilestone(row.milestone))
    .sort(
      (a, b) =>
        ORDER.indexOf(a.milestone as MilestoneCode) -
        ORDER.indexOf(b.milestone as MilestoneCode),
    )
    .map((row) => ({
      milestone: row.milestone as MilestoneCode,
      startedAt: row.startedAt.toISOString(),
      dueAt: row.dueAt.toISOString(),
      metAt: row.metAt?.toISOString(),
      overdueAt: row.overdueAt?.toISOString(),
      pausedAt: row.pausedAt?.toISOString(),
      pauseReason: row.pauseReason ?? undefined,
    }));
  return {
    milestones,
    overdue:
      !closed &&
      rows.some((row) => !row.metAt && !!row.overdueAt && !row.pausedAt),
    paused: !closed && rows.some((row) => !row.metAt && !!row.pausedAt),
  };
}
