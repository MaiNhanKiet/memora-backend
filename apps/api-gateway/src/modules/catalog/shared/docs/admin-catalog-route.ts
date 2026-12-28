import { applyDecorators, type Type } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';

/** What every admin route of the catalog has in common. */
export function ApiAdminCatalogRoute(
  summary: string,
  description: string,
  answer: {
    type: Type<unknown>;
    status?: number;
    isArray?: boolean;
    paginated?: boolean;
  },
  badRequest = 'A filter is not valid',
) {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({
      summary,
      description: `Requires \`catalog.manage\`. ${description}`,
    }),
    ApiSuccessResponse(answer),
    ApiBadRequestResponse({ description: badRequest }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse(),
    ApiServiceUnavailableResponse({
      description:
        'A service does not answer. `ASSET_CHECK_UNAVAILABLE`: a file could not be checked, so nothing was saved.',
    }),
  );
}
