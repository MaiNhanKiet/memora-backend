import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiExtraModels,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiResponse,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
  getSchemaPath,
} from '@nestjs/swagger';
import { DEFAULT_SUCCESS_MESSAGE } from '@app/common';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  InAppNotificationDto,
  MarkAllNotificationsReadDto,
  NotificationListMetaDto,
  PushDeviceDto,
  UnreadNotificationCountDto,
} from '../dto/notification.dto';

const OWNER_ONLY =
  'Any signed-in user, own notifications only (recipient user, or the linked customer identity). Another user’s notification id answers 404.';

const notFound = () =>
  ApiNotFoundResponse({
    description: 'Not an inbox notification of the current user',
  });

export function ApiListOwnNotifications() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: '[PLATF-012] List the current user’s notifications',
      description: `${OWNER_ONLY} Newest first, cursor paging by (createdAt, id): pass \`meta.nextCursor\` as \`cursor\`. \`meta.unreadCount\` counts every unread notification of the user. Deprecated \`page\` (offset paging) and \`unread=true\` are kept one release for the shipper app.`,
    }),
    ApiExtraModels(InAppNotificationDto, NotificationListMetaDto),
    ApiOkResponse({
      description: DEFAULT_SUCCESS_MESSAGE,
      schema: {
        type: 'object',
        required: ['statusCode', 'message', 'data', 'meta'],
        properties: {
          statusCode: { type: 'number', example: 200 },
          message: { type: 'string', example: DEFAULT_SUCCESS_MESSAGE },
          data: {
            type: 'array',
            items: { $ref: getSchemaPath(InAppNotificationDto) },
          },
          meta: { $ref: getSchemaPath(NotificationListMetaDto) },
        },
      },
    }),
    ApiUnauthorizedResponse(),
  );
}

export function ApiCountOwnUnreadNotifications() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: 'Unread notification count of the current user',
      description: OWNER_ONLY,
    }),
    ApiSuccessResponse({ type: UnreadNotificationCountDto }),
    ApiUnauthorizedResponse(),
  );
}

export function ApiGetOwnNotification() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: 'One notification of the current user',
      description: OWNER_ONLY,
    }),
    ApiSuccessResponse({ type: InAppNotificationDto }),
    ApiUnauthorizedResponse(),
    notFound(),
  );
}

export function ApiMarkOwnNotificationRead() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary:
        '[PLATF-013] Mark one of the current user’s notifications as read (idempotent)',
      description: OWNER_ONLY,
    }),
    ApiSuccessResponse({ type: InAppNotificationDto }),
    ApiUnauthorizedResponse(),
    notFound(),
  );
}

export function ApiMarkOwnNotificationUnread() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary:
        'Mark one of the current user’s notifications as unread (idempotent)',
      description: OWNER_ONLY,
    }),
    ApiSuccessResponse({ type: InAppNotificationDto }),
    ApiUnauthorizedResponse(),
    notFound(),
  );
}

export function ApiMarkAllOwnNotificationsRead(options?: {
  deprecated?: boolean;
}) {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary:
        'Mark every unread notification of the current user as read (idempotent)',
      description:
        options?.deprecated === true
          ? 'Deprecated alias of PATCH /notifications/read-all, kept one release for the shipper app.'
          : OWNER_ONLY,
      deprecated: options?.deprecated === true,
    }),
    ApiSuccessResponse({ type: MarkAllNotificationsReadDto }),
    ApiUnauthorizedResponse(),
  );
}

export function ApiDeleteOwnNotification() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary:
        'Delete one of the current user’s notifications (soft delete, idempotent)',
      description: OWNER_ONLY,
    }),
    ApiNoContentResponse({ description: 'Deleted (or already deleted)' }),
    ApiUnauthorizedResponse(),
    notFound(),
  );
}

const DEVICE_OWNER =
  'Any signed-in user. The device is always registered to the current user (from the access token, never from the body).';

export function ApiRegisterOwnPushDevice() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: 'Register this app installation for push notifications (FCM)',
      description: `${DEVICE_OWNER} Upsert by \`installationId\`: call after every sign-in and whenever FCM issues a new token. An installation registered by another account moves to the current user. Push is sent only for inbox notifications and only while the server has push enabled; registering works either way.`,
    }),
    ApiSuccessResponse({ type: PushDeviceDto }),
    ApiBadRequestResponse({
      description: 'Invalid installation id, token, platform or app version',
    }),
    ApiUnauthorizedResponse(),
  );
}

export function ApiUnregisterOwnPushDevice() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: 'Stop push notifications to this app installation',
      description: `${DEVICE_OWNER} Call on sign-out or before switching account. Idempotent for the owner.`,
    }),
    ApiNoContentResponse({ description: 'Push stopped for the installation' }),
    ApiUnauthorizedResponse(),
    ApiNotFoundResponse({
      description: 'Unknown installation, or registered by another user',
    }),
  );
}

export function ApiNotificationStream() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiProduces('text/event-stream'),
    ApiOperation({
      summary: 'Realtime inbox signals (Server-Sent Events)',
      description: [
        'Open with a fetch-based SSE client and the Bearer header (never a token in the URL).',
        'Events: `unread_count` on open, `notification.created`, `notification.read`, `notification.unread`,',
        '`notification.read_all`, `notification.deleted`, `resync` (re-read through REST), `heartbeat` every 25 s,',
        'and `close` before the server ends the stream (reason TOKEN_INVALID: refresh the token then reconnect;',
        'STREAM_LIMIT: more than 5 streams for the user, the oldest is closed; SHUTDOWN: reconnect).',
        'Signals are hints only: the inbox REST routes stay the source of truth.',
      ].join(' '),
    }),
    ApiResponse({
      status: 200,
      description: 'Stream open (Content-Type: text/event-stream)',
    }),
    ApiUnauthorizedResponse(),
    ApiServiceUnavailableResponse({
      description: 'Realtime signals are not configured on this Gateway',
    }),
  );
}
