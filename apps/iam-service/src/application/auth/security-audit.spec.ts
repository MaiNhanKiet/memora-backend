import { Logger } from '@nestjs/common';
import { toBackfillJob } from '../../../prisma/security-audit-backfill';
import { SECURITY_AUDIT_ACTION, toPlatformAuditJob } from './security-audit';
import type { SecurityAuditPublisher } from './security-audit.publisher';
import { SecurityAuditService } from './security-audit.service';

const USER = '11111111-1111-4111-8111-111111111111';
const ADMIN = '22222222-2222-4222-8222-222222222222';
const EVENT = '55555555-5555-4555-8555-555555555555';

describe('IAM security audit to platform audit', () => {
  it('maps a self action with the user as actor and entity', () => {
    expect(
      toPlatformAuditJob({
        id: EVENT,
        userId: USER,
        action: SECURITY_AUDIT_ACTION.LOGIN,
        outcome: 'success',
        occurredAt: new Date('2026-12-10T01:00:00.000Z'),
        metadata: { method: 'google', email: 'a@b.c', token: 'x' },
      }),
    ).toEqual({
      auditId: EVENT,
      source: 'iam',
      occurredAt: '2026-12-10T01:00:00.000Z',
      actorUserId: USER,
      action: 'login',
      entityType: 'iam_user',
      entityId: USER,
      resultStatus: 'SUCCESS',
      changeSummary: {},
      metadata: { outcome: 'success', details: { method: 'google' } },
    });
  });

  it('uses the Admin as actor for a status change and none when unknown', () => {
    const statusChange = toPlatformAuditJob({
      id: EVENT,
      userId: USER,
      action: SECURITY_AUDIT_ACTION.USER_STATUS_CHANGED,
      outcome: 'success',
      occurredAt: new Date(),
      metadata: {
        previousStatus: 'ACTIVE',
        nextStatus: 'LOCKED',
        actorUserId: ADMIN,
      },
    });
    expect(statusChange.actorUserId).toBe(ADMIN);
    expect(statusChange.entityId).toBe(USER);

    const legacyRoleAssigned = toPlatformAuditJob({
      id: EVENT,
      userId: USER,
      action: SECURITY_AUDIT_ACTION.ROLE_ASSIGNED,
      outcome: 'success',
      occurredAt: new Date(),
      metadata: { roleId: 'r-1' },
    });
    expect(legacyRoleAssigned.actorUserId).toBeUndefined();
    expect(legacyRoleAssigned.resultStatus).toBe('SUCCESS');
  });

  it('backfills a legacy row with its own id as auditId (rerun safe)', () => {
    const row = {
      id: EVENT,
      userId: USER,
      action: 'google_account_linked',
      outcome: 'success',
      metadata: { emailDiffers: true, primary: true, nested: { a: 1 } },
      createdAt: new Date('2026-01-02T03:04:05.000Z'),
    };
    const first = toBackfillJob(row);
    expect(first).toMatchObject({
      auditId: EVENT,
      occurredAt: '2026-01-02T03:04:05.000Z',
      // e-mail keys stay filtered, as in the legacy admin response.
      metadata: { outcome: 'success', details: { primary: 'true' } },
    });
    expect(toBackfillJob(row)).toEqual(first);
  });

  it('never throws into the auth flow when publishing fails', () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const publish = jest.fn(() => {
      throw new Error('redis down');
    });
    const publisher: SecurityAuditPublisher = { publish };
    const service = new SecurityAuditService(publisher);
    expect(() =>
      service.record({ userId: USER, action: SECURITY_AUDIT_ACTION.LOGIN }),
    ).not.toThrow();
    expect(publish).toHaveBeenCalledTimes(1);
    jest.restoreAllMocks();
  });
});
