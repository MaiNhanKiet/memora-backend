import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { AuthenticatedPrincipal } from '@app/auth';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { NotificationGrpcClient } from '../../clients/notification-grpc.client';
import {
  ApiRegisterOwnPushDevice,
  ApiUnregisterOwnPushDevice,
} from '../docs/notifications.swagger';
import {
  PushInstallationParamDto,
  RegisterPushDeviceDto,
} from '../dto/notification.dto';

/**
 * Push devices (FCM) of the signed-in user (plan notification-realtime-push section 5). No
 * permission code: every authenticated user manages only its own installations; Experience takes
 * the owner from the verified actor and answers 404 for another user's installation.
 */
@ApiTags('notifications')
@Controller('notifications/devices')
export class NotificationDevicesController {
  constructor(private readonly notifications: NotificationGrpcClient) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiRegisterOwnPushDevice()
  register(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() body: RegisterPushDeviceDto,
  ) {
    return this.notifications.registerDevice({
      actor: toVerifiedActor(user),
      installationId: body.installationId,
      fcmToken: body.fcmToken,
      platform: body.platform,
      ...(body.appVersion !== undefined &&
        body.appVersion !== '' && { appVersion: body.appVersion }),
    });
  }

  @Delete(':installationId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiUnregisterOwnPushDevice()
  async unregister(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() params: PushInstallationParamDto,
  ): Promise<void> {
    await this.notifications.unregisterDevice({
      actor: toVerifiedActor(user),
      installationId: params.installationId,
    });
  }
}
