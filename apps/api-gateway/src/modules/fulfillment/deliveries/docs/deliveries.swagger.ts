import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { StaffDeliveryDto } from '../dto/deliveries.response.dto';

function ApiDeliveryRoute(summary: string, description: string) {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({
      summary,
      description: `Requires \`delivery.manage\`. ${description}`,
    }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse(),
    ApiBadRequestResponse({
      description: 'Not valid. `DELIVERY_DATA_INVALID` with `details`',
    }),
  );
}

export function ApiListDeliveriesDocs() {
  return applyDecorators(
    ApiDeliveryRoute('Every delivery', 'The latest delivery day first.'),
    ApiSuccessResponse({
      type: StaffDeliveryDto,
      isArray: true,
      paginated: true,
    }),
  );
}

export function ApiCancelDeliveryDocs() {
  return applyDecorators(
    ApiDeliveryRoute(
      'Cancel a booking that the store cannot keep',
      'The customer keeps the order and is asked to choose another day. When it was in a published trip its shipper is told. Repeated: the same answer.',
    ),
    ApiSuccessResponse({ type: StaffDeliveryDto }),
    ApiNotFoundResponse({ description: '`DELIVERY_NOT_FOUND`' }),
    ApiConflictResponse({
      description:
        '`DELIVERY_NOT_BOOKED`: it is not booked, or it is on its way already',
    }),
  );
}
