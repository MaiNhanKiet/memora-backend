import {
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { NotificationGrpcClient } from '../../clients/notification-grpc.client';
import {
  ApiListOwnNotifications,
  ApiMarkOwnNotificationRead,
} from '../docs/notifications.swagger';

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
    @Query() query: PaginationQueryDto,
  ) {
    const { page, limit } = query;
    const { items, total } = await this.notifications.list({
      actor: toVerifiedActor(user),
      page,
      limit,
    });
    return toPaginatedSuccessResponse({
      data: items ?? [],
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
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
