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
import {
  SystemConfigurationDto,
  SystemConfigurationVersionDto,
} from '../dto/system-configuration.dto';

const READ_PERMISSIONS =
  'Requires DELIVERY_ASSIGN (Manager, read only) or SYSTEM_SETTINGS_MANAGE (Admin). The response is not cacheable (Cache-Control: private, no-store).';

export function ApiListSystemConfigurations() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: 'List the system configurations',
      description: `Every key of the central configuration store (optionally one group) with its current value, version, default, limits and description. ${READ_PERMISSIONS}`,
    }),
    ApiSuccessResponse({ type: SystemConfigurationDto, isArray: true }),
    ApiBadRequestResponse({ description: 'VALIDATION_ERROR: unknown group' }),
    ApiForbiddenResponse(),
  );
}

export function ApiUpdateSystemConfiguration() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: 'Change one system configuration (Admin)',
      description:
        'Requires SYSTEM_SETTINGS_MANAGE. Each change adds a new version and keeps the previous one in the history. A change applies only to actions after it: hold deadlines and reminders already planned, open redeliveries and published trips keep their values. Services pick up a change within 60 seconds.',
    }),
    ApiSuccessResponse({ type: SystemConfigurationDto, status: 200 }),
    ApiBadRequestResponse({
      description:
        'VALIDATION_ERROR for a malformed body. SYSTEM_CONFIGURATION_INVALID_VALUE when the value has the wrong type, is outside the limits or off the step, or when DELIVERY_HOLD_REMINDER_HOURS would not be lower than DELIVERY_HOLD_HOURS (lower the reminder first).',
    }),
    ApiForbiddenResponse(),
    ApiNotFoundResponse({
      description:
        'SYSTEM_CONFIGURATION_NOT_FOUND: unknown key, or the key has no stored version (migration not applied)',
    }),
    ApiConflictResponse({
      description:
        'SYSTEM_CONFIGURATION_CONFLICT: expectedVersion is not the current version (reload and retry). REQUEST_ID_IN_USE: the requestId was already used with another key, value or caller.',
    }),
  );
}

export function ApiListSystemConfigurationHistory() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: 'Version history of one system configuration',
      description: `Versions of the key, newest first (at most 100), the current one included. ${READ_PERMISSIONS}`,
    }),
    ApiSuccessResponse({ type: SystemConfigurationVersionDto, isArray: true }),
    ApiForbiddenResponse(),
    ApiNotFoundResponse({
      description: 'SYSTEM_CONFIGURATION_NOT_FOUND: unknown key',
    }),
  );
}
