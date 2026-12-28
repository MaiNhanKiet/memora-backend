import {
  InvalidAuditJobError,
  StoreAuditEventUseCase,
  toAuditEvent,
} from './store-audit-event.use-case';

const ID = '11111111-1111-4111-8111-111111111111';
const USER = '22222222-2222-4222-8222-222222222222';
const JOB = {
  auditId: ID,
  occurredAt: '2026-12-27T08:00:00.000Z',
  action: 'ROLE_ASSIGNED',
  entityType: 'users',
  entityId: USER,
  actorUserId: USER,
  changes: { roleCode: 'MANAGER' },
  ipAddress: '::ffff:203.0.113.10',
};

describe('toAuditEvent', () => {
  it('reads a complete job', () => {
    expect(toAuditEvent(JOB)).toEqual({
      id: ID,
      createdAt: new Date(JOB.occurredAt),
      action: 'ROLE_ASSIGNED',
      entityType: 'users',
      entityId: USER,
      actorUserId: USER,
      changes: { roleCode: 'MANAGER' },
      ipAddress: '203.0.113.10',
    });
  });

  it.each([
    ['payload', null],
    ['payload', []],
    ['auditId', { ...JOB, auditId: 'x' }],
    ['occurredAt', { ...JOB, occurredAt: 'yesterday' }],
    ['action', { ...JOB, action: ' ' }],
    ['entityType', { ...JOB, entityType: undefined }],
  ])('refuses a job without a good %s', (reason, job) => {
    expect(() => toAuditEvent(job)).toThrow(InvalidAuditJobError);
    expect(() => toAuditEvent(job)).toThrow(reason);
  });

  it('keeps the event when only a detail is wrong', () => {
    expect(
      toAuditEvent({
        ...JOB,
        actorUserId: 'system',
        entityId: 7,
        ipAddress: 'unknown',
        changes: 'none',
      }),
    ).toMatchObject({
      action: 'ROLE_ASSIGNED',
      actorUserId: undefined,
      entityId: undefined,
      ipAddress: undefined,
      changes: undefined,
    });
  });

  it('replaces changes that are too large by a marker', () => {
    const { changes } = toAuditEvent({
      ...JOB,
      changes: { text: 'x'.repeat(20_000) },
    });
    expect(changes).toMatchObject({ truncated: true });
    expect(changes).not.toHaveProperty('text');
  });
});

it('stores the event under the id of the job', async () => {
  const store = jest.fn().mockResolvedValue(true);
  await expect(
    new StoreAuditEventUseCase({ store, list: jest.fn() }).execute(JOB),
  ).resolves.toBe(true);
  expect(store).toHaveBeenCalledWith(expect.objectContaining({ id: ID }));
});
