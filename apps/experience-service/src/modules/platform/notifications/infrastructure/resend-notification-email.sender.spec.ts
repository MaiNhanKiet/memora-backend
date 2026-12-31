import { EmailSendError } from '../application/notification-email.sender';
import {
  ResendNotificationEmailSender,
  type ResendNotificationPayload,
} from './resend-notification-email.sender';

const EMAIL = {
  to: 'alice@example.test',
  title: 'Đơn <b>MEM-1</b>',
  body: 'Mở <a href="https://evil.test">đây</a>',
  actionPath: '/orders/1',
  idempotencyKey: 'n-1',
};

describe('ResendNotificationEmailSender', () => {
  const send = jest.fn();
  const sender = new ResendNotificationEmailSender(
    {
      apiKey: 're_test',
      from: 'MEMORA <no-reply@example.test>',
      templateId: 'memora-notification',
      webBaseUrl: 'https://memora.example.test',
    },
    { send },
  );

  beforeEach(() => jest.resetAllMocks());

  it('fills the template and lets no HTML through', async () => {
    send.mockResolvedValue({ error: null });
    await sender.send(EMAIL);
    expect(send).toHaveBeenCalledWith(
      {
        from: 'MEMORA <no-reply@example.test>',
        to: ['alice@example.test'],
        subject: 'MEMORA - Đơn <b>MEM-1</b>',
        template: {
          id: 'memora-notification',
          variables: {
            TITLE: 'Đơn ‹b›MEM-1‹/b›',
            BODY: 'Mở ‹a href="https://evil.test"›đây‹/a›',
            LINK_URL: 'https://memora.example.test/orders/1',
          },
        },
      },
      { idempotencyKey: 'n-1' },
    );
  });

  it('sends a file as base64', async () => {
    send.mockResolvedValue({ error: null });
    await sender.send({
      ...EMAIL,
      attachment: {
        fileName: 'MEMORA-hoa-don-MEM1.pdf',
        mimeType: 'application/pdf',
        content: Buffer.from('%PDF-'),
      },
    });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        attachments: [
          {
            filename: 'MEMORA-hoa-don-MEM1.pdf',
            contentType: 'application/pdf',
            content: 'JVBERi0=',
          },
        ],
      }),
      { idempotencyKey: 'n-1' },
    );
  });

  it('sends the two facts, and leaves them out when the notice has none', async () => {
    send.mockResolvedValue({ error: null });
    await sender.send({
      ...EMAIL,
      facts: [
        { label: 'Giá báo', value: '<b>3.850.000đ' },
        { label: 'Giữ giá đến', value: '31/12/2026' },
      ],
    });
    await sender.send(EMAIL);
    const variables = send.mock.calls.map(
      ([payload]: [ResendNotificationPayload]) => payload.template.variables,
    );
    expect(variables[0]).toMatchObject({
      MAIN_LABEL: 'Giá báo',
      MAIN_VALUE: '‹b›3.850.000đ',
      SIDE_LABEL: 'Giữ giá đến',
      SIDE_VALUE: '31/12/2026',
    });
    expect(Object.keys(variables[1])).toEqual(['TITLE', 'BODY', 'LINK_URL']);
  });

  it('links to the home page when the notice has no page', async () => {
    send.mockResolvedValue({ error: null });
    await sender.send({ ...EMAIL, actionPath: undefined });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        template: expect.objectContaining({
          variables: expect.objectContaining({
            LINK_URL: 'https://memora.example.test/',
          }) as unknown,
        }) as unknown,
      }),
      expect.anything(),
    );
  });

  it.each([
    ['validation_error', 'REJECTED'],
    ['rate_limit_exceeded', 'BUSY'],
    ['daily_quota_exceeded', 'BUSY'],
    ['monthly_quota_exceeded', 'BUSY'],
  ])('%s is %s', async (name, kind) => {
    send.mockResolvedValue({ error: { name } });
    await expect(sender.send(EMAIL)).rejects.toMatchObject({
      kind,
      code: `RESEND_${name}`,
    });
  });

  it('says UNREACHABLE when the call fails or never answers, without the address', async () => {
    send.mockRejectedValue(new Error('connect alice@example.test'));
    const error = await sender.send(EMAIL).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(EmailSendError);
    expect(error).toMatchObject({ kind: 'UNREACHABLE' });
    expect((error as Error).message).not.toContain('alice');

    jest.useFakeTimers();
    send.mockReturnValue(new Promise(() => undefined));
    const waiting = expect(sender.send(EMAIL)).rejects.toMatchObject({
      kind: 'UNREACHABLE',
    });
    await jest.advanceTimersByTimeAsync(10_000);
    await waiting;
    jest.useRealTimers();
  });
});
