import {
  Controller,
  ServiceUnavailableException,
  Sse,
  UnauthorizedException,
  type MessageEvent,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Observable } from 'rxjs';
import type { AuthenticatedPrincipal } from '@app/auth';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { hasAccessCredential } from '../../../iam/auth/gateway-principal';
import { ApiNotificationStream } from '../docs/notifications.swagger';
import { NotificationStreamService } from './notification-stream.service';

/**
 * GET /api/v1/notifications/stream (decision N8): fetch-based SSE with the Bearer header, same
 * as the payment stream; never a token in the URL. Any signed-in user, own signals only.
 * Registered before NotificationsController so `stream` is not read as `:notificationId`.
 */
@ApiTags('notifications')
@Controller('notifications')
export class NotificationStreamController {
  constructor(private readonly streams: NotificationStreamService) {}

  @Sse('stream')
  @ApiNotificationStream()
  stream(
    @CurrentUser() user: AuthenticatedPrincipal,
  ): Observable<MessageEvent> {
    if (!hasAccessCredential(user)) {
      throw new UnauthorizedException();
    }
    if (!this.streams.available) {
      throw new ServiceUnavailableException(
        'Realtime notifications are unavailable',
      );
    }
    return this.streams.open(user);
  }
}
