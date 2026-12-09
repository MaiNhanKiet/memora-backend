import {
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import { SuccessResponse, toPaginationMeta } from '@app/common';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { NotificationGrpcClient } from '../../clients/notification-grpc.client';
import {
  ApiListOwnNotifications,
  ApiMarkAllOwnNotificationsRead,
  ApiMarkOwnNotificationRead,
} from '../docs/notifications.swagger';
import { ListOwnNotificationsQueryDto } from '../dto/notification.dto';

@ApiTags('notifications')
@RequirePermissions(PERMISSIONS.DELIVERY_ACCEPT)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationGrpcClient) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ApiListOwnNotifications()
  async list(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: ListOwnNotificationsQueryDto,
  ) {
    const { page, limit } = query;
    // proto3 leaves zero counts off the wire.
    const { items, total, unreadCount } = await this.notifications.list({
      actor: toVerifiedActor(user),
      page,
      limit,
      unreadOnly: query.unread === true,
    });
    const meta = {
      ...toPaginationMeta({ page, limit, total: total ?? 0 }),
      unreadCount: unreadCount ?? 0,
    };
    return new SuccessResponse(items ?? [], { meta });
  }

  @Post('read-all')
  @HttpCode(HttpStatus.OK)
  @ApiMarkAllOwnNotificationsRead()
  async markAllRead(@CurrentUser() user: AuthenticatedPrincipal) {
    const { markedCount } = await this.notifications.markAllRead({
      actor: toVerifiedActor(user),
    });
    return { markedCount: markedCount ?? 0 };
  }

  @Patch(':notificationId/read')
  @ApiMarkOwnNotificationRead()
  markRead(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('notificationId', ParseUUIDPipe) notificationId: string,
  ) {
    return this.notifications.markRead({
      actor: toVerifiedActor(user),
      notificationId,
    });
  }
}
