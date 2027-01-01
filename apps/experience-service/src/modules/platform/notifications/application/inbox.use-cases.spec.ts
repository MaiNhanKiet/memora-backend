import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { InboxSignals } from './inbox-signals';
import { InboxUseCases } from './inbox.use-cases';
import type {
  NotificationRepository,
  StoredNotification,
} from './notification.repository';

const USER = '11111111-1111-4111-8111-111111111111';
const ID = '22222222-2222-4222-8222-222222222222';
const ACTOR = { userId: USER };
const NOTICE: StoredNotification = {
  id: ID,
  userId: USER,
  notificationType: 'ORDER_CANCELLED',
  title: 'Tiêu đề',
  body: 'Nội dung',
  actionPath: '/orders/1',
  emailStatus: 'NONE',
  createdAt: new Date('2026-12-27T08:00:00.000Z'),
};

describe('InboxUseCases', () => {
  const repository = {
    countUnread: jest.fn(),
    listAfter: jest.fn(),
    listPage: jest.fn(),
    findOwn: jest.fn(),
    setRead: jest.fn(),
    markAllRead: jest.fn(),
  };
  const signals = { send: jest.fn() };
  const inbox = new InboxUseCases(
    repository as unknown as NotificationRepository,
    signals as unknown as InboxSignals,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    repository.countUnread.mockResolvedValue(3);
  });

  it('pages with a cursor and never shows how the email went', async () => {
    repository.listAfter.mockResolvedValue({ items: [NOTICE], hasMore: true });
    const first = await inbox.list({ actor: ACTOR, page: 0, limit: 1 });
    expect(first).toEqual({
      items: [
        {
          notificationId: ID,
          notificationType: 'ORDER_CANCELLED',
          title: 'Tiêu đề',
          body: 'Nội dung',
          actionPath: '/orders/1',
          createdAt: '2026-12-27T08:00:00.000Z',
        },
      ],
      total: 0,
      unreadCount: 3,
      nextCursor: expect.any(String) as string,
    });

    repository.listAfter.mockResolvedValue({ items: [], hasMore: false });
    const second = await inbox.list({
      actor: ACTOR,
      page: 0,
      limit: 1,
      cursor: first.nextCursor,
      status: 'unread',
    });
    expect(repository.listAfter).toHaveBeenLastCalledWith(USER, {
      after: { createdAt: NOTICE.createdAt, id: ID },
      limit: 1,
      status: 'unread',
    });
    expect(second.nextCursor).toBeUndefined();
  });

  it('keeps offset paging for the shipper app', async () => {
    repository.listPage.mockResolvedValue({ items: [NOTICE], total: 5 });
    await expect(
      inbox.list({ actor: ACTOR, page: 2, limit: 1, unreadOnly: true }),
    ).resolves.toMatchObject({ total: 5, unreadCount: 3 });
    expect(repository.listPage).toHaveBeenCalledWith(USER, {
      page: 2,
      limit: 1,
      status: 'unread',
    });
  });

  it.each([
    { limit: 101 },
    { limit: -1 },
    { page: -1 },
    { cursor: '!!' },
    { status: 'deleted' as 'read' },
    { status: 'read' as const, unreadOnly: true },
  ])('refuses the list request %j', async (change) => {
    await expect(
      inbox.list({ actor: ACTOR, page: 0, limit: 20, ...change }),
    ).rejects.toThrow(BadRequestException);
  });

  it('reads and unreads, and tells the open pages only when something changed', async () => {
    const readAt = new Date('2026-12-27T09:00:00.000Z');
    repository.setRead.mockResolvedValue({
      item: { ...NOTICE, readAt },
      changed: true,
    });
    const request = { actor: ACTOR, notificationId: ID.toUpperCase() };
    await expect(inbox.markRead(request)).resolves.toMatchObject({
      readAt: readAt.toISOString(),
    });
    expect(repository.setRead).toHaveBeenCalledWith(USER, ID, expect.any(Date));
    repository.setRead.mockResolvedValue({ item: NOTICE, changed: true });
    await inbox.markUnread(request);
    expect(repository.setRead).toHaveBeenLastCalledWith(USER, ID, null);
    expect(
      signals.send.mock.calls.map(
        ([, event]) => (event as { type: string }).type,
      ),
    ).toEqual(['notification.read', 'notification.unread']);

    signals.send.mockClear();
    repository.setRead.mockResolvedValue({ item: NOTICE, changed: false });
    await inbox.markRead(request);
    await inbox.markUnread(request);
    repository.markAllRead.mockResolvedValue(0);
    await expect(inbox.markAllRead({ actor: ACTOR })).resolves.toEqual({
      markedCount: 0,
    });
    expect(signals.send).not.toHaveBeenCalled();

    repository.markAllRead.mockResolvedValue(2);
    await inbox.markAllRead({ actor: ACTOR });
    expect(signals.send).toHaveBeenCalledWith(
      USER,
      expect.objectContaining({ type: 'notification.read_all' }),
      expect.any(Date),
    );
  });

  it("answers 404 for somebody else's notice and 400 for a bad id", async () => {
    repository.findOwn.mockResolvedValue(undefined);
    repository.setRead.mockResolvedValue(undefined);
    const request = { actor: ACTOR, notificationId: ID };
    await expect(inbox.get(request)).rejects.toThrow(NotFoundException);
    await expect(inbox.markRead(request)).rejects.toThrow(NotFoundException);
    await expect(inbox.markUnread(request)).rejects.toThrow(NotFoundException);
    await expect(
      inbox.get({ actor: ACTOR, notificationId: 'x' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('needs a signed-in user', async () => {
    for (const actor of [{}, { guestSessionId: 'g-1' }]) {
      await expect(inbox.countUnread({ actor })).rejects.toThrow();
    }
    expect(repository.countUnread).not.toHaveBeenCalled();
  });
});
