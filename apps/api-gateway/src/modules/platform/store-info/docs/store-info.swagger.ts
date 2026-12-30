import { applyDecorators } from '@nestjs/common';
import { ApiOperation, ApiServiceUnavailableResponse } from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { StoreInfoDto } from '../dto/store-info.dto';

export function ApiGetStoreInfo() {
  return applyDecorators(
    ApiOperation({
      summary: 'Where the store is and when it is open',
      description:
        'For everybody. An Admin changes the contact and the holidays with `PUT /admin/settings/store_contact` and `store_holidays`.',
    }),
    ApiSuccessResponse({ type: StoreInfoDto }),
    ApiServiceUnavailableResponse(),
  );
}
