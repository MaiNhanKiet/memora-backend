import { applyDecorators } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiExtraModels,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  getSchemaPath,
} from '@nestjs/swagger';
import { DEFAULT_SUCCESS_MESSAGE } from '@app/common';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  InAppNotificationDto,
  MarkAllNotificationsReadDto,
  NotificationListMetaDto,
} from '../dto/notification.dto';

export function ApiListOwnNotifications() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: '[PLATF-012] List notifications for the current shipper',
      description:
        '`meta.unreadCount` counts every unread notification of the user; `unread=true` lists only unread ones.',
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
  );
}

export function ApiMarkOwnNotificationRead() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary:
        '[PLATF-013] Mark one of the current shipper’s notifications as read',
    }),
    ApiSuccessResponse({ type: InAppNotificationDto }),
    ApiNotFoundResponse(),
  );
}

export function ApiMarkAllOwnNotificationsRead() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary:
        'Mark every unread notification of the current shipper as read (idempotent)',
    }),
    ApiSuccessResponse({ type: MarkAllNotificationsReadDto }),
  );
}
