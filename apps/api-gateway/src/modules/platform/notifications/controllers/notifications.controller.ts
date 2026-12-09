import {
  BadRequestException,
  Controller,
  Delete,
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
import type { AuthenticatedPrincipal } from '@app/auth';
import {
  SuccessResponse,
  toPaginationMeta,
  type PaginationMeta,
} from '@app/common';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { NotificationGrpcClient } from '../../clients/notification-grpc.client';
import {
  ApiCountOwnUnreadNotifications,
  ApiDeleteOwnNotification,
  ApiGetOwnNotification,
  ApiListOwnNotifications,
  ApiMarkAllOwnNotificationsRead,
  ApiMarkOwnNotificationRead,
  ApiMarkOwnNotificationUnread,
} from '../docs/notifications.swagger';
import { ListOwnNotificationsQueryDto } from '../dto/notification.dto';

/** Cursor-mode list meta (not the offset PaginationMeta shape). */
interface NotificationCursorMeta {
  readonly limit: number;
  readonly unreadCount: number;
  readonly nextCursor: string | null;
}

/**
 * Inbox of the signed-in user. No permission code: every authenticated user (customer and every
 * staff role) reads only its own notifications; Experience scopes each query to the verified
 * actor and answers 404 for another user's id. No @Public: JwtAuthGuard still requires a Bearer.
 * Static paths are declared before `:notificationId`.
 */
@ApiTags('notifications')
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
    if (query.page !== undefined && query.cursor !== undefined) {
      throw new BadRequestException('Use either cursor or page, not both');
    }
    const { limit } = query;
    // proto3 leaves zero counts and empty strings off the wire.
    const { items, total, unreadCount, nextCursor } =
      await this.notifications.list({
        actor: toVerifiedActor(user),
        page: query.page ?? 0,
        limit,
        unreadOnly: query.unread === true,
        ...(query.cursor !== undefined && { cursor: query.cursor }),
        ...(query.status !== undefined && { status: query.status }),
      });
    if (query.page !== undefined) {
      const meta = {
        ...toPaginationMeta({ page: query.page, limit, total: total ?? 0 }),
        unreadCount: unreadCount ?? 0,
        nextCursor: null,
      };
      return new SuccessResponse(items ?? [], { meta });
    }
    const meta: NotificationCursorMeta = {
      limit,
      unreadCount: unreadCount ?? 0,
      nextCursor: nextCursor ? nextCursor : null,
    };
    // The envelope copies `meta` as is; cursor paging has no page/total.
    return new SuccessResponse(items ?? [], {
      meta: meta as unknown as PaginationMeta,
    });
  }

  @Get('unread-count')
  @Header('Cache-Control', 'private, no-store')
  @ApiCountOwnUnreadNotifications()
  async unreadCount(@CurrentUser() user: AuthenticatedPrincipal) {
    const { unreadCount } = await this.notifications.countUnread({
      actor: toVerifiedActor(user),
    });
    return { unreadCount: unreadCount ?? 0 };
  }

  @Patch('read-all')
  @ApiMarkAllOwnNotificationsRead()
  markAllRead(@CurrentUser() user: AuthenticatedPrincipal) {
    return this.readAll(user);
  }

  /** Deprecated alias of PATCH /notifications/read-all, kept one release for the shipper app. */
  @Post('read-all')
  @HttpCode(HttpStatus.OK)
  @ApiMarkAllOwnNotificationsRead({ deprecated: true })
  markAllReadLegacy(@CurrentUser() user: AuthenticatedPrincipal) {
    return this.readAll(user);
  }

  @Get(':notificationId')
  @Header('Cache-Control', 'private, no-store')
  @ApiGetOwnNotification()
  get(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('notificationId', ParseUUIDPipe) notificationId: string,
  ) {
    return this.notifications.get({
      actor: toVerifiedActor(user),
      notificationId,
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

  @Patch(':notificationId/unread')
  @ApiMarkOwnNotificationUnread()
  markUnread(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('notificationId', ParseUUIDPipe) notificationId: string,
  ) {
    return this.notifications.markUnread({
      actor: toVerifiedActor(user),
      notificationId,
    });
  }

  @Delete(':notificationId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiDeleteOwnNotification()
  async delete(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('notificationId', ParseUUIDPipe) notificationId: string,
  ): Promise<void> {
    await this.notifications.delete({
      actor: toVerifiedActor(user),
      notificationId,
    });
  }

  private async readAll(user: AuthenticatedPrincipal) {
    const { markedCount } = await this.notifications.markAllRead({
      actor: toVerifiedActor(user),
    });
    return { markedCount: markedCount ?? 0 };
  }
}
