import { toSecurityAuditEventFromAuditLog } from './user-management-http.mapper';

describe('toSecurityAuditEventFromAuditLog', () => {
  it('keeps the legacy response shape from a platform audit row', () => {
    expect(
      toSecurityAuditEventFromAuditLog({
        id: '55555555-5555-4555-8555-555555555555',
        action: 'user_status_changed',
        entityType: 'iam_user',
        resultStatus: 'SUCCESS',
        metadataJson: JSON.stringify({
          source: 'iam',
          outcome: 'success',
          details: { previousStatus: 'ACTIVE', nextStatus: 'LOCKED', n: 1 },
        }),
        createdAt: '2026-12-10T00:00:00.000Z',
      }),
    ).toEqual({
      id: '55555555-5555-4555-8555-555555555555',
      action: 'user_status_changed',
      outcome: 'success',
      createdAt: '2026-12-10T00:00:00.000Z',
      metadata: { previousStatus: 'ACTIVE', nextStatus: 'LOCKED' },
    });
  });

  it('derives the outcome from the result when metadata lacks it', () => {
    expect(
      toSecurityAuditEventFromAuditLog({
        id: 'x',
        action: 'login',
        entityType: 'iam_user',
        resultStatus: 'FAILURE',
        createdAt: '2026-12-10T00:00:00.000Z',
      }),
    ).toMatchObject({ outcome: 'failure', metadata: {} });
  });
});
