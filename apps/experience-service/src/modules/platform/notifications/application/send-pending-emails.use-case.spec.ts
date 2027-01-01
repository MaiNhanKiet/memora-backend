import { Logger } from '@nestjs/common';
import type { EmailAttachments } from './email-attachments';
import type {
  NotificationEmailQueue,
  PendingEmailResult,
} from './notification-email.queue';
import { EmailSendError } from './notification-email.sender';
import type { StoredNotification } from './notification.repository';
import {
  EMAIL_RETRY_MINUTES,
  SendPendingEmailsUseCase,
} from './send-pending-emails.use-case';

const START = Date.parse('2026-12-27T08:00:00.000Z');
const MINUTE = 60_000;

/** The table in memory, with the same rules as the SQL. */
class FakeQueue implements NotificationEmailQueue {
  readonly status = new Map<string, PendingEmailResult | 'PENDING'>();

  constructor(private readonly rows: readonly StoredNotification[]) {
    for (const { id } of rows) this.status.set(id, 'PENDING');
  }

  failOlderThan(createdBefore: Date): Promise<number> {
    const old = this.pending().filter((row) => row.createdAt <= createdBefore);
    for (const { id } of old) this.status.set(id, 'FAILED');
    return Promise.resolve(old.length);
  }

  async processNext(
    query: { createdAfter: Date; skipIds: readonly string[] },
    handle: (notice: StoredNotification) => Promise<PendingEmailResult>,
  ): Promise<boolean> {
    const row = this.pending().find(
      ({ id, createdAt }) =>
        createdAt > query.createdAfter && !query.skipIds.includes(id),
    );
    if (row === undefined) return false;
    const result = await handle(row);
    if (result !== 'KEEP') this.status.set(row.id, result);
    return true;
  }

  private pending(): StoredNotification[] {
    return this.rows.filter(({ id }) => this.status.get(id) === 'PENDING');
  }
}

function notice(id: string, createdAt = START): StoredNotification {
  return {
    id,
    userId: `user-of-${id}`,
    notificationType: 'DELIVERY_FAILED',
    title: 'Tiêu đề',
    body: 'Nội dung',
    actionPath: '/orders/1',
    facts: [
      { label: 'Đơn hàng', value: 'MEM-1' },
      { label: 'Cần làm', value: 'Chọn ngày nhận' },
    ],
    emailStatus: 'PENDING',
    createdAt: new Date(createdAt),
  };
}

function setup(
  rows: readonly StoredNotification[],
  configured = { sender: true, recipients: true },
) {
  const queue = new FakeQueue(rows);
  const send = jest.fn().mockResolvedValue(undefined);
  const emailOf = jest.fn((userId: string) =>
    Promise.resolve<string | undefined>(`${userId}@example.test`),
  );
  const read = jest.fn();
  const useCase = new SendPendingEmailsUseCase(
    queue,
    { configured: configured.sender, send },
    {
      configured: configured.recipients,
      activeUserIdsByRole: jest.fn(),
      emailOf,
    },
    { read } as unknown as EmailAttachments,
  );
  return {
    queue,
    send,
    emailOf,
    read,
    run: (at: number) => useCase.run(() => at),
  };
}

describe('SendPendingEmailsUseCase', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockReturnValue();
    jest.spyOn(Logger.prototype, 'error').mockReturnValue();
  });
  afterEach(() => jest.restoreAllMocks());

  it('sends every pending email once, with the notice id as the key', async () => {
    const t = setup([notice('a'), notice('b')]);
    await t.run(START);
    await t.run(START);
    expect(t.send).toHaveBeenCalledTimes(2);
    expect(t.send).toHaveBeenCalledWith({
      to: 'user-of-a@example.test',
      title: 'Tiêu đề',
      body: 'Nội dung',
      facts: notice('a').facts,
      actionPath: '/orders/1',
      idempotencyKey: 'a',
    });
    expect([...t.queue.status.values()]).toEqual(['SENT', 'SENT']);
  });

  it('sends the file that goes with a notice, and waits when it is not there', async () => {
    const t = setup([{ ...notice('a'), attachmentAssetId: 'file' }]);
    t.read.mockRejectedValueOnce(new EmailSendError('REJECTED', 'X'));
    await t.run(START);
    expect(t.send).not.toHaveBeenCalled();
    expect(t.queue.status.get('a')).toBe('PENDING');

    const attachment = { fileName: 'a.pdf', mimeType: 'application/pdf' };
    t.read.mockResolvedValue(attachment);
    await t.run(START + MINUTE);
    expect(t.read).toHaveBeenLastCalledWith('file');
    expect(t.send).toHaveBeenCalledWith(
      expect.objectContaining({ attachment }),
    );
    expect(t.queue.status.get('a')).toBe('SENT');
  });

  it('marks a person without a verified email NONE', async () => {
    const t = setup([notice('a')]);
    t.emailOf.mockResolvedValue(undefined);
    await t.run(START);
    expect(t.send).not.toHaveBeenCalled();
    expect(t.queue.status.get('a')).toBe('NONE');
  });

  it('goes on with the others when one email is refused, and tries it again after 1, 5, 15, 60 and 240 minutes', async () => {
    const t = setup([notice('bad'), notice('good')]);
    t.send.mockImplementation(
      ({ idempotencyKey }: { idempotencyKey: string }) =>
        idempotencyKey === 'bad'
          ? Promise.reject(new EmailSendError('REJECTED', 'RESEND_validation'))
          : Promise.resolve(),
    );
    const tries = () =>
      t.send.mock.calls.filter(
        ([email]) =>
          (email as { idempotencyKey: string }).idempotencyKey === 'bad',
      ).length;
    let now = START;
    await t.run(now);
    expect(t.queue.status.get('good')).toBe('SENT');
    expect(tries()).toBe(1);

    for (const [index, minutes] of EMAIL_RETRY_MINUTES.entries()) {
      await t.run(now + minutes * MINUTE - 1);
      expect(tries()).toBe(index + 1);
      now += minutes * MINUTE;
      await t.run(now);
      expect(tries()).toBe(index + 2);
    }
    expect(t.queue.status.get('bad')).toBe('FAILED');
  });

  it('stops at once when Resend does not answer: the others would fail too', async () => {
    const t = setup([notice('a'), notice('b')]);
    t.send.mockRejectedValue(new EmailSendError('UNREACHABLE', 'X'));
    await t.run(START);
    expect(t.send).toHaveBeenCalledTimes(1);
  });

  it('does not count a full quota or an IAM outage as a try', async () => {
    const t = setup([notice('a')]);
    t.send.mockRejectedValue(new EmailSendError('BUSY', 'X'));
    for (let i = 0; i < 10; i += 1) await t.run(START + i);
    expect(t.queue.status.get('a')).toBe('PENDING');

    t.emailOf.mockRejectedValueOnce(new Error('IAM down'));
    await t.run(START);
    t.send.mockResolvedValue(undefined);
    await t.run(START);
    expect(t.queue.status.get('a')).toBe('SENT');
  });

  it('gives up after 24 hours', async () => {
    const t = setup([notice('old', START - 24 * 60 * MINUTE), notice('new')]);
    await t.run(START);
    expect(t.queue.status.get('old')).toBe('FAILED');
    expect(t.queue.status.get('new')).toBe('SENT');
  });

  it.each([
    { sender: false, recipients: true },
    { sender: true, recipients: false },
  ])('waits while something is not configured: %j', async (configured) => {
    const t = setup([notice('a')], configured);
    await t.run(START);
    expect(t.queue.status.get('a')).toBe('PENDING');
    expect(t.send).not.toHaveBeenCalled();
  });
});
