import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiPreconditionFailedResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { CareServiceDto, ManagedCareServiceDto } from '../dto/services.dto';

const INVALID = () =>
  ApiBadRequestResponse({
    description: 'Not valid. `SERVICE_DATA_INVALID` with `details`',
  });

export function ApiListServicesDocs() {
  return applyDecorators(
    ApiOperation({
      summary: 'The after-sales services and what they cost',
      description:
        'A signed-in person, or a guest with a verified phone or email. Only the services the store offers now.',
    }),
    ApiSuccessResponse({ type: CareServiceDto, isArray: true }),
  );
}

function ApiStaffRoute(
  permission: string,
  summary: string,
  description: string,
) {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({
      summary,
      description: `Requires \`${permission}\`. ${description}`,
    }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse(),
  );
}

export function ApiListManagedServicesDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'claim.intake',
      'All after-sales services',
      'Also those that are switched off.',
    ),
    ApiSuccessResponse({ type: ManagedCareServiceDto, isArray: true }),
  );
}

export function ApiCreateServiceDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'claim.manage',
      'Add an after-sales service',
      'It is switched on at once. The code and the type never change afterwards.',
    ),
    ApiSuccessResponse({ type: ManagedCareServiceDto, status: 201 }),
    INVALID(),
    ApiConflictResponse({ description: '`SERVICE_CODE_TAKEN`' }),
  );
}

export function ApiUpdateServiceDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'claim.manage',
      'Change an after-sales service',
      'Fields that are not sent stay. A new price holds for every proposal nobody agreed to yet. A service that is switched off stays in the proposals it is in.',
    ),
    ApiSuccessResponse({ type: ManagedCareServiceDto }),
    INVALID(),
    ApiNotFoundResponse({ description: '`SERVICE_NOT_FOUND`' }),
    ApiPreconditionFailedResponse({
      description:
        '`SERVICE_PRICE_REQUIRED`: a paid service needs a price before it is switched on',
    }),
  );
}
