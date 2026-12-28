import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { SETTINGS, SETTING_KEYS } from '@app/contracts';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { SettingDto } from '../dto/setting.dto';

const RULES = SETTING_KEYS.map(
  (key) => `- \`${key}\`: ${SETTINGS[key].rule}`,
).join('\n');

export function ApiListSettings() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: 'List the system settings',
      description:
        'Every key with the value in force, its default and its meaning. Requires `setting.manage` or `delivery.manage` (read only). The history of a key is `GET /admin/audit-logs?entityType=settings&field=<key>`.',
    }),
    ApiSuccessResponse({ type: SettingDto, isArray: true }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse(),
    ApiServiceUnavailableResponse(),
  );
}

export function ApiUpdateSetting() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: 'Change one system setting',
      description: `Requires \`setting.manage\`. The change is saved together with its audit event and applies only to what happens after it. Other services see it within 60 seconds. The same value again changes nothing.\n\nRules:\n${RULES}`,
    }),
    ApiSuccessResponse({ type: SettingDto, status: 200 }),
    ApiBadRequestResponse({
      description:
        'VALIDATION_ERROR for a malformed body. SETTING_INVALID_VALUE when the value breaks the rule of its key.',
    }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse(),
    ApiNotFoundResponse({ description: 'SETTING_NOT_FOUND: unknown key' }),
    ApiConflictResponse({
      description:
        'SETTING_CHANGED: somebody saved the key after it was read. Reload and try again.',
    }),
    ApiServiceUnavailableResponse(),
  );
}
