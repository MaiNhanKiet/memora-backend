import { estimatedCompletionDate } from './claim-policy';

describe('C-ETA estimatedCompletionDate', () => {
  it('is the Vietnam calendar date of the target completion', () => {
    // 18:30 UTC on 19/12 is 01:30 on 20/12 in Vietnam.
    expect(
      estimatedCompletionDate(
        'RESOLUTION_IN_PROGRESS',
        new Date('2026-12-19T18:30:00.000Z'),
      ),
    ).toBe('2026-12-20');
    expect(
      estimatedCompletionDate(
        'DECISION_PENDING',
        new Date('2026-12-20T16:59:59.000Z'),
      ),
    ).toBe('2026-12-20');
  });

  it('is absent while no target is set', () => {
    expect(
      estimatedCompletionDate('RESOLUTION_IN_PROGRESS', null),
    ).toBeUndefined();
  });

  it.each(['READY_FOR_RETURN', 'CLOSED', 'CANCELLED', 'REJECTED'])(
    'is absent once the claim is %s',
    (status) => {
      expect(
        estimatedCompletionDate(status, new Date('2026-12-20T03:00:00.000Z')),
      ).toBeUndefined();
    },
  );
});
