import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiExtraModels,
  ApiForbiddenResponse,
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
  TestNotificationDto,
  UnreadNotificationCountDto,
} from '../dto/notification.dto';

const OWNER_ONLY =
  'Any signed-in user, own notifications only. Another user’s notification id answers 404.';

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

export function ApiMarkAllOwnNotificationsRead() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary:
        'Mark every unread notification of the current user as read (idempotent)',
      description: OWNER_ONLY,
    }),
    ApiSuccessResponse({ type: MarkAllNotificationsReadDto }),
    ApiUnauthorizedResponse(),
  );
}

export function ApiSendTestNotification() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: 'Send yourself a sample of one notification type',
      description:
        'Requires `setting.manage`. Goes only to the caller, with made-up values and a title that starts with `[Thử]`. A type that also has an email sends it at once, and `emailStatus` and `emailReason` say how it went: use it to check the Resend template and key.',
    }),
    ApiSuccessResponse({ type: TestNotificationDto, status: 201 }),
    ApiBadRequestResponse({ description: 'Unknown notification type' }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse({ description: 'Missing `setting.manage`' }),
    ApiServiceUnavailableResponse({
      description: 'Experience does not answer',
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
        '`notification.read_all`, `resync` (re-read through REST), `heartbeat` every 25 s,',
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
