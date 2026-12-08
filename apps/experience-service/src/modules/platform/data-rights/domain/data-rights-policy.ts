type Decision =
  | 'VERIFY'
  | 'HOLD'
  | 'RESUME'
  | 'APPROVE'
  | 'REJECT'
  | 'START'
  | 'COMPLETE'
  | 'FAIL';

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
      return status === 'APPROVED' ? 'PROCESSING' : undefined;
    case 'COMPLETE':
      return status === 'PROCESSING' && !onHold ? 'COMPLETED' : undefined;
    case 'FAIL':
      return status === 'PROCESSING' && !onHold ? 'FAILED' : undefined;
  }
}
