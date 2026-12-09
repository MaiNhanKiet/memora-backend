type Decision =
  | 'VERIFY'
  | 'HOLD'
  | 'RESUME'
  | 'APPROVE'
  | 'REJECT'
  | 'START'
  | 'COMPLETE'
  | 'FAIL';

/**
 * DATA-01 (WP-C3): START runs the background execution and may be repeated from FAILED. The
 * outcome is set by the execution, so a manual COMPLETE is refused. FAIL stays as the Admin's
 * escape for a run that stopped without an outcome (for example a lost worker); START retries.
 */
export function nextDataRightsStatus(
  status: string,
  decision: Decision,
  onHold: boolean,
): string | undefined {
  switch (decision) {
    case 'VERIFY':
      return status === 'SUBMITTED' ? 'UNDER_REVIEW' : undefined;
    case 'HOLD':
    case 'RESUME':
      return (status === 'UNDER_REVIEW' || status === 'PROCESSING') &&
        onHold === (decision === 'RESUME')
        ? status
        : undefined;
    case 'APPROVE':
      return status === 'UNDER_REVIEW' && !onHold ? 'APPROVED' : undefined;
    case 'REJECT':
      return status === 'SUBMITTED' || status === 'UNDER_REVIEW'
        ? 'REJECTED'
        : undefined;
    case 'START':
      return status === 'APPROVED' || status === 'FAILED'
        ? 'PROCESSING'
        : undefined;
    case 'COMPLETE':
      return undefined;
    case 'FAIL':
      return status === 'PROCESSING' && !onHold ? 'FAILED' : undefined;
  }
}
