import { Logger } from '@nestjs/common';
import { UnrecoverableError } from 'bullmq';
import { PlatformAuditWorker } from '../infrastructure/platform-audit.worker';
import { toAuditLogsWhere } from '../infrastructure/prisma-audit.repository';
import type { AuditRepository, StoreAuditEventInput } from './audit.repository';
import { ListAuditLogsUseCase } from './audit.use-cases';
import {
  PurgeExpiredAuditLogsUseCase,
  clampRetentionDays,
} from './purge-expired-audit-logs.use-case';
import {
  InvalidAuditJobError,
  StoreAuditEventUseCase,
  toStoreAuditEventInput,
} from './store-audit-event.use-case';

const AUDIT_ID = '55555555-5555-4555-8555-555555555555';
const USER = '11111111-1111-4111-8111-111111111111';
const IDENTITY = '22222222-2222-4222-8222-222222222222';
const ORDER = '33333333-3333-4333-8333-333333333333';

function repository(overrides: Partial<AuditRepository> = {}): AuditRepository {
  return {
    listAuditLogs: jest.fn().mockResolvedValue({ items: [], total: 0 }),
    createAuditLog: jest.fn(),
    storeAuditEvent: jest.fn().mockResolvedValue(true),
    deleteCreatedBefore: jest.fn().mockResolvedValue(0),
    ...overrides,
  };
}

const job = {
  auditId: AUDIT_ID,
  source: 'gateway',
  occurredAt: '2026-12-10T08:00:00.000Z',
  actorUserId: USER,
  action: 'POST /orders/:orderId/cancel',
  entityType: 'orders',
  entityId: ORDER,
  requestId: 'req-1',
  resultStatus: 'SUCCESS',
  changeSummary: { reason: 'x' },
  metadata: { httpStatus: 201 },
  ipAddress: '203.0.113.10',
  userAgent: 'agent',
};

describe('platform audit storage (Experience)', () => {
  it('maps a job to a row with the auditId as id and the action time', () => {
    expect(toStoreAuditEventInput(job)).toEqual({
      id: AUDIT_ID,
      createdAt: new Date('2026-12-10T08:00:00.000Z'),
      actorUserId: USER,
      actorCustomerIdentityId: undefined,
      action: 'POST /orders/:orderId/cancel',
      entityType: 'orders',
      entityId: ORDER,
      requestId: 'req-1',
      traceId: undefined,
      resultStatus: 'SUCCESS',
      changeSummaryJson: { reason: 'x' },
      metadataJson: { httpStatus: 201, source: 'gateway' },
      ipAddress: '203.0.113.10',
      userAgent: 'agent',
    });
  });

  it('drops invalid ids and IP instead of failing, rejects a broken job', () => {
    const row = toStoreAuditEventInput({
      ...job,
      actorUserId: 'nope',
      entityId: '1; DROP TABLE',
      ipAddress: 'x',
    });
    expect(row.actorUserId).toBeUndefined();
    expect(row.entityId).toBeUndefined();
    expect(row.ipAddress).toBeUndefined();
    expect(() => toStoreAuditEventInput({ ...job, auditId: 'x' })).toThrow(
      InvalidAuditJobError,
    );
    expect(() =>
      toStoreAuditEventInput({ ...job, resultStatus: 'MAYBE' }),
    ).toThrow(InvalidAuditJobError);
    expect(() => toStoreAuditEventInput({ ...job, source: 'web' })).toThrow(
      InvalidAuditJobError,
    );
  });

  it('is idempotent: a redelivered job stores nothing new', async () => {
    const storeAuditEvent = jest
      .fn<Promise<boolean>, [StoreAuditEventInput]>()
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    const useCase = new StoreAuditEventUseCase(repository({ storeAuditEvent }));
    await expect(useCase.execute(job)).resolves.toBe(true);
    await expect(useCase.execute(job)).resolves.toBe(false);
    expect(storeAuditEvent.mock.calls[0][0].id).toBe(AUDIT_ID);
    expect(storeAuditEvent.mock.calls[1][0].id).toBe(AUDIT_ID);
  });

  it('worker fails an invalid job at once and lets a database error retry', async () => {
    const store = new StoreAuditEventUseCase(
      repository({
        storeAuditEvent: jest.fn().mockRejectedValue(new Error('db down')),
      }),
    );
    const worker = new PlatformAuditWorker({ get: jest.fn() } as never, store);
    await expect(worker.handle({ data: { auditId: 'bad' } })).rejects.toThrow(
      UnrecoverableError,
    );
    await expect(worker.handle({ data: job })).rejects.toThrow('db down');
  });

  it('purges in batches until a short batch, with the clamped retention', async () => {
    const deleteCreatedBefore = jest
      .fn()
      .mockResolvedValueOnce(1000)
      .mockResolvedValueOnce(1000)
      .mockResolvedValueOnce(7);
    const purge = new PurgeExpiredAuditLogsUseCase(
      repository({ deleteCreatedBefore }),
      { retentionDays: () => Promise.resolve(10) },
    );
    const now = new Date('2026-12-10T00:00:00.000Z');
    const result = await purge.run(now);
    expect(result).toEqual({ retentionDays: 90, deleted: 2007 });
    expect(deleteCreatedBefore).toHaveBeenCalledTimes(3);
    expect(deleteCreatedBefore).toHaveBeenCalledWith(
      new Date('2026-09-11T00:00:00.000Z'),
      1000,
    );
  });

  it('falls back to 365 days when the retention source fails', async () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const deleteCreatedBefore = jest.fn().mockResolvedValue(0);
    const purge = new PurgeExpiredAuditLogsUseCase(
      repository({ deleteCreatedBefore }),
      { retentionDays: () => Promise.reject(new Error('config down')) },
    );
    await expect(purge.run(new Date())).resolves.toMatchObject({
      retentionDays: 365,
    });
    expect(clampRetentionDays(5000)).toBe(1825);
    expect(clampRetentionDays(Number.NaN)).toBe(365);
    jest.restoreAllMocks();
  });

  it('filters by entity id and customer identity', async () => {
    const listAuditLogs = jest.fn().mockResolvedValue({ items: [], total: 0 });
    const useCase = new ListAuditLogsUseCase(repository({ listAuditLogs }));
    await useCase.execute({
      actor: { userId: USER },
      entityType: 'iam_user',
      entityId: ORDER.toUpperCase(),
      actorCustomerIdentityId: IDENTITY,
    });
    expect(listAuditLogs).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'iam_user',
        entityId: ORDER,
        actorCustomerIdentityId: IDENTITY,
      }),
    );
    await expect(
      useCase.execute({ actor: { userId: USER }, entityId: 'x' }),
    ).rejects.toThrow('Invalid entityId parameter');
    expect(
      toAuditLogsWhere({
        entityType: 'iam_user',
        entityId: ORDER,
        actorCustomerIdentityId: IDENTITY,
        skip: 0,
        take: 20,
      }),
    ).toEqual({
      entity_type: 'iam_user',
      entity_id: ORDER,
      actor_customer_identity_id: IDENTITY,
    });
  });
});
