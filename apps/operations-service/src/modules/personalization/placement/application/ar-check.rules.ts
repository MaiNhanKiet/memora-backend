import type { ArCheck, ArWarning } from '@app/contracts';
import type { PlacementRecord } from './placement.repository';

/** Stored in `ar_verdict` when the worker did not answer in time; checked again on submit. */
export const AR_PENDING = 'PENDING';

/** Verdicts that produce a warning (A5). The warning never blocks anything. */
const WEAK_VERDICTS: ReadonlySet<string> = new Set(['YEU', 'KHONG_QUET_DUOC']);

/**
 * Fingerprints placed smaller than this are told to ENLARGE; larger ones to pick another
 * version (a different frame, offset or zoom). Plain documented rule, not a worker output.
 */
export const FINGERPRINT_ENLARGE_BELOW_MM = 8;

/** Numbers and label the worker returned in the very call that produced the stored verdict. */
export interface FreshArResult {
  readonly verdict: string;
  readonly label: string;
  readonly passed: number;
  readonly total: number;
}

/**
 * SOUNDWAVE: HAIRLINE and OSCILLOSCOPE are thin lines the scanner reads poorly, so the first
 * advice is another style; CLASSIC is already the sturdiest, so another segment.
 * FINGERPRINT: a small placement is told to ENLARGE, otherwise to choose another version.
 */
export function arWarningSuggestion(
  personalizationPackage: string,
  waveStyle: string | undefined,
  sizeMm: number,
): string {
  if (personalizationPackage === 'SOUNDWAVE') {
    return waveStyle === 'HAIRLINE' || waveStyle === 'OSCILLOSCOPE'
      ? 'CHANGE_STYLE'
      : 'CHOOSE_ANOTHER_SEGMENT';
  }
  return sizeMm < FINGERPRINT_ENLARGE_BELOW_MM
    ? 'ENLARGE'
    : 'CHOOSE_ANOTHER_VERSION';
}

/** `{ arCheck, arWarning }` for a stored placement; empty when it was never checked. */
export function arOf(
  record: PlacementRecord,
  personalizationPackage: string,
  fresh?: FreshArResult,
): { arCheck?: ArCheck; arWarning?: ArWarning } {
  const verdict = record.arVerdict;
  if (verdict === undefined) {
    return {};
  }
  const sameAsFresh = fresh?.verdict === verdict;
  const arCheck: ArCheck = {
    verdict,
    ...(sameAsFresh && fresh !== undefined
      ? { label: fresh.label, passed: fresh.passed, total: fresh.total }
      : {}),
    ...(verdict === AR_PENDING || record.arCheckedAt === undefined
      ? {}
      : { checkedAt: record.arCheckedAt.toISOString() }),
  };
  if (!WEAK_VERDICTS.has(verdict)) {
    return { arCheck };
  }
  return {
    arCheck,
    arWarning: {
      verdict,
      suggestion: arWarningSuggestion(
        personalizationPackage,
        record.waveStyle,
        record.widthMm,
      ),
    },
  };
}
