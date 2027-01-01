import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { AUTHORIZATION_METADATA } from '@app/auth';
import type { NotificationGrpcClient } from '../../clients/notification-grpc.client';
import { SendTestNotificationDto } from '../dto/notification.dto';
import { AdminNotificationsController } from './admin-notifications.controller';

const USER = { userId: '11111111-1111-4111-8111-111111111111' };
const NOTICE = {
  notificationId: '22222222-2222-4222-8222-222222222222',
  notificationType: 'REFUND_PAID',
  title: '[Thử] Đã chuyển khoản hoàn tiền',
  body: 'Khoản hoàn tiền đã được chuyển.',
  actionPath: '/',
  createdAt: '2026-12-27T08:00:00.000Z',
};

describe('AdminNotificationsController', () => {
  const client = { sendTest: jest.fn() };
  const controller = new AdminNotificationsController(
    client as unknown as NotificationGrpcClient,
  );

  it('sends the notice to the caller and says how the email went', async () => {
    client.sendTest.mockResolvedValueOnce({
      notification: NOTICE,
      emailStatus: 'SENT',
      emailReason: '',
    });
    await expect(
      controller.sendTest(USER, { notificationType: 'REFUND_PAID' }),
    ).resolves.toEqual({ ...NOTICE, emailStatus: 'SENT' });
    expect(client.sendTest).toHaveBeenCalledWith({
      actor: { userId: USER.userId },
      notificationType: 'REFUND_PAID',
    });

    client.sendTest.mockResolvedValueOnce({
      notification: NOTICE,
      emailStatus: 'FAILED',
      emailReason: 'RESEND_not_found',
    });
    await expect(
      controller.sendTest(USER, { notificationType: 'REFUND_PAID' }),
    ).resolves.toMatchObject({
      emailStatus: 'FAILED',
      emailReason: 'RESEND_not_found',
    });
  });

  it('is only for people who manage settings', () => {
    expect(
      Reflect.getMetadata(
        AUTHORIZATION_METADATA.PERMISSIONS,
        Object.getOwnPropertyDescriptor(
          AdminNotificationsController.prototype,
          'sendTest',
        )?.value as object,
      ),
    ).toEqual(['setting.manage']);
  });

  it.each([{}, { notificationType: 'NOPE' }, { notificationType: ['x'] }])(
    'refuses the body %j',
    (body) => {
      expect(
        validateSync(plainToInstance(SendTestNotificationDto, body)),
      ).toHaveLength(1);
    },
  );
});
