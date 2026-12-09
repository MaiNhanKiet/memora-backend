import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { OperationalSettingDto } from '../dto/operational-setting.dto';

export function ApiListOperationalSettings() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary:
        'List the operational settings (bookable delivery capacity ratio, redelivery fee)',
      description:
        'Requires DELIVERY_ASSIGN (Manager, read only) or SYSTEM_SETTINGS_MANAGE (Admin). The response is not cacheable (Cache-Control: private, no-store).',
    }),
    ApiSuccessResponse({ type: OperationalSettingDto, isArray: true }),
    ApiForbiddenResponse(),
  );
}

export function ApiUpdateOperationalSetting() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: 'Change one operational setting (Admin)',
      description:
        'Requires SYSTEM_SETTINGS_MANAGE. Every change is recorded in a history with the old and new value, the Admin and the requestId. A new capacity ratio applies to bookings made after the change; confirmed bookings are never removed. A new redelivery fee applies to redeliveries opened after the change; an open redelivery keeps the fee fixed when it was opened.',
    }),
    ApiSuccessResponse({ type: OperationalSettingDto, status: 200 }),
    ApiBadRequestResponse({
      description:
        'VALIDATION_ERROR for an unknown key or a malformed body. Message OPERATIONAL_SETTING_INVALID_VALUE when the value is outside the range of the key.',
    }),
    ApiForbiddenResponse(),
    ApiNotFoundResponse({
      description: 'The setting row does not exist (migration not applied)',
    }),
    ApiConflictResponse({
      description:
        'OPERATIONAL_SETTING_CONFLICT: expectedUpdatedAt is not the current updatedAt (reload and retry). Message "The same operational setting request has different data": the requestId was already used with another key, value or caller.',
    }),
  );
}
