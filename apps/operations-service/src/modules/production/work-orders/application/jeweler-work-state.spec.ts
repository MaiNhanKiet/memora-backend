import { failedCriteriaOf, jewelerWorkState } from './jeweler-work-state';

describe('J-BE-01 jeweler work state', () => {
  const base = { status: 'ASSIGNED', pendingIncidentCount: 0 };

  it('groups active work by start, incidents and completion', () => {
    expect(jewelerWorkState(base)).toEqual({ workState: 'TO_DO' });
    expect(
      jewelerWorkState({ ...base, status: 'IN_PROGRESS', startedAt: 't' }),
    ).toEqual({ workState: 'IN_PROGRESS' });
    expect(
      jewelerWorkState({
        ...base,
        status: 'IN_PROGRESS',
        startedAt: 't',
        pendingIncidentCount: 2,
      }),
    ).toEqual({ workState: 'BLOCKED' });
    // COMPLETED is not PASS: without a QC result it waits for QC.
    expect(
      jewelerWorkState({
        ...base,
        status: 'COMPLETED',
        completedAt: 't',
        qcRound: {},
      }),
    ).toEqual({ workState: 'AWAITING_QC' });
  });

  it('ends on PASS or a decided FAIL; a FAIL alone waits for the Manager', () => {
    const done = { ...base, status: 'COMPLETED', completedAt: 't' };
    expect(jewelerWorkState({ ...done, qcRound: { result: 'PASS' } })).toEqual({
      workState: 'ENDED',
      endReason: 'QC_PASSED',
    });
    expect(jewelerWorkState({ ...done, qcRound: { result: 'FAIL' } })).toEqual({
      workState: 'QC_FAILED_AWAITING_DECISION',
    });
    expect(
      jewelerWorkState({
        ...done,
        qcRound: { result: 'FAIL', disposition: 'REWORK' },
      }),
    ).toEqual({ workState: 'ENDED', endReason: 'REWORK_ISSUED' });
    expect(
      jewelerWorkState({
        ...done,
        qcRound: { result: 'FAIL', disposition: 'SCRAP' },
      }),
    ).toEqual({ workState: 'ENDED', endReason: 'SCRAPPED' });
    expect(jewelerWorkState({ ...base, status: 'CANCELLED' })).toEqual({
      workState: 'ENDED',
      endReason: 'CANCELLED',
    });
  });

  it('lists only the checklist criteria recorded as failed', () => {
    expect(
      failedCriteriaOf({
        design: true,
        size: false,
        finishing: false,
        engraving: true,
        other: false,
      }),
    ).toEqual(['size', 'finishing']);
    expect(failedCriteriaOf(null)).toEqual([]);
  });
});
