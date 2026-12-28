import { Logger } from '@nestjs/common';
import { runWithCorrelation, ANONYMOUS_ACTOR } from '@app/logger';
import type { PlatformAuditJob } from '@app/contracts';
import {
  SECURITY_AUDIT_ACTION,
  safeAuditChanges,
  toPlatformAuditJob,
} from './security-audit';
import { SecurityAuditService } from './security-audit.service';

const USER = '11111111-1111-4111-8111-111111111111';
const ADMIN = '22222222-2222-4222-8222-222222222222';
const ROLE = '33333333-3333-4333-8333-333333333333';
const EVENT = {
  auditId: '55555555-5555-4555-8555-555555555555',
  occurredAt: new Date('2026-12-27T01:00:00.000Z'),
};

describe('IAM security audit', () => {
  it('names the user as actor of what they did to their own account', () => {
    expect(
      toPlatformAuditJob(
        {
          userId: USER,
          action: SECURITY_AUDIT_ACTION.LOGIN,
          changes: { method: 'google' },
        },
        { ...EVENT, ipAddress: '203.0.113.7' },
      ),
    ).toEqual({
      auditId: EVENT.auditId,
      occurredAt: '2026-12-27T01:00:00.000Z',
      actorUserId: USER,
      action: 'LOGIN',
      entityType: 'users',
      entityId: USER,
      changes: { method: 'google' },
      ipAddress: '203.0.113.7',
    });
  });

  it('names the Admin as actor of a change to somebody else', () => {
    expect(
      toPlatformAuditJob(
        {
          userId: USER,
          actorUserId: ADMIN,
          action: SECURITY_AUDIT_ACTION.USER_STATUS_CHANGED,
          changes: { status: ['ACTIVE', 'LOCKED'] },
        },
        EVENT,
      ),
    ).toMatchObject({
      actorUserId: ADMIN,
      entityId: USER,
      changes: { status: ['ACTIVE', 'LOCKED'] },
    });
  });

  it('has no actor when the system gave the role', () => {
    const job = toPlatformAuditJob(
      {
        userId: USER,
        action: SECURITY_AUDIT_ACTION.ROLE_ASSIGNED,
        changes: { role: [null, 'CUSTOMER'] },
      },
      EVENT,
    );
    expect(job.actorUserId).toBeUndefined();
  });

  it('points at the role when its permissions change', () => {
    expect(
      toPlatformAuditJob(
        {
          roleId: ROLE,
          actorUserId: ADMIN,
          action: SECURITY_AUDIT_ACTION.ROLE_PERMISSION_GRANTED,
          changes: { role: 'MANAGER', permission: [null, 'order.manage'] },
        },
        EVENT,
      ),
    ).toMatchObject({
      actorUserId: ADMIN,
      entityType: 'roles',
      entityId: ROLE,
      changes: { role: 'MANAGER', permission: [null, 'order.manage'] },
    });
  });

  it('drops keys and values that look like personal data or secrets', () => {
    expect(
      safeAuditChanges({
        method: 'local',
        email: ['old', 'new'],
        phoneNumber: '0900000000',
        resetToken: 'x',
        note: [null, 'someone@example.test'],
        changed: ['fullName', 'email'],
      }),
    ).toEqual({ method: 'local', changed: ['fullName', 'email'] });
    expect(safeAuditChanges({ email: 'a@b.co' })).toBeUndefined();
    expect(safeAuditChanges(undefined)).toBeUndefined();
  });

  it('adds the client address of the request', () => {
    const publish = jest.fn<void, [PlatformAuditJob]>();
    const service = new SecurityAuditService({ publish });
    runWithCorrelation(
      {
        requestId: 'r-1',
        actor: { ...ANONYMOUS_ACTOR },
        clientIp: '203.0.113.7',
      },
      () =>
        service.record({ userId: USER, action: SECURITY_AUDIT_ACTION.LOGIN }),
    );
    expect(publish.mock.calls[0][0].ipAddress).toBe('203.0.113.7');
  });

  it('never throws into the auth flow when publishing fails', () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const publish = jest.fn(() => {
      throw new Error('redis down');
    });
    const service = new SecurityAuditService({ publish });
    expect(() =>
      service.record({ userId: USER, action: SECURITY_AUDIT_ACTION.LOGIN }),
    ).not.toThrow();
    expect(publish).toHaveBeenCalledTimes(1);
    jest.restoreAllMocks();
  });
});
