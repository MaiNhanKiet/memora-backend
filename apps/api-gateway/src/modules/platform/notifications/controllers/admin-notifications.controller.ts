import { Body, Controller, Header, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { NotificationGrpcClient } from '../../clients/notification-grpc.client';
import { ApiSendTestNotification } from '../docs/notifications.swagger';
import {
  SendTestNotificationDto,
  type TestNotificationDto,
} from '../dto/notification.dto';

@ApiTags('notifications')
@Controller('admin/notifications')
export class AdminNotificationsController {
  constructor(private readonly notifications: NotificationGrpcClient) {}

  /** Only to the caller: there is no way to name another person. */
  @Post('test')
  @RequirePermissions(PERMISSIONS.SETTING_MANAGE)
  @Header('Cache-Control', 'no-store')
  @ApiSendTestNotification()
  async sendTest(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() { notificationType }: SendTestNotificationDto,
  ): Promise<TestNotificationDto> {
    const { notification, emailStatus, emailReason } =
      await this.notifications.sendTest({
        actor: toVerifiedActor(user),
        notificationType,
      });
    return {
      ...notification,
      emailStatus,
      ...(emailReason && { emailReason }),
    };
  }
}
