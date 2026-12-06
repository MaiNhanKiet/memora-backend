import { applyDecorators } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiOperation,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { InAppNotificationDto } from '../dto/notification.dto';

export function ApiListOwnNotifications() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: '[PLATF-012] List notifications for the current shipper',
    }),
    ApiSuccessResponse({
      type: InAppNotificationDto,
      isArray: true,
      paginated: true,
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
