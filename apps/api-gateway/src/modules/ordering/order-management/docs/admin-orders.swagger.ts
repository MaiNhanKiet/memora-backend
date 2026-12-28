import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  AdminOrderDto,
  AdminOrderListItemDto,
  OrderActionCountsDto,
  OrderEventDto,
  OrderStageCountsDto,
} from '../dto/admin-orders.response.dto';

function ApiStaffRoute(summary: string, description = '') {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({
      summary,
      description: `Requires \`order.read\`. ${description}`,
    }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse(),
    ApiServiceUnavailableResponse(),
  );
}

const orderNotFound = () =>
  ApiNotFoundResponse({ description: '`ORDER_NOT_FOUND`' });

export function ApiListAdminOrdersDocs() {
  return applyDecorators(
    ApiStaffRoute('Orders', 'Newest first.'),
    ApiSuccessResponse({
      type: AdminOrderListItemDto,
      isArray: true,
      paginated: true,
    }),
    ApiBadRequestResponse({ description: 'A filter is not valid' }),
  );
}

export function ApiOrderStageCountsDocs() {
  return applyDecorators(
    ApiStaffRoute('How many orders are in each state'),
    ApiSuccessResponse({ type: OrderStageCountsDto }),
  );
}

export function ApiOrderActionCountsDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'How many orders wait for something',
      'An order can be in several of them.',
    ),
    ApiSuccessResponse({ type: OrderActionCountsDto }),
  );
}

export function ApiGetAdminOrderDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'One order',
      'As the customer sees it, with the parts of each ring and the lots they are held from. Links of files end after ten minutes.',
    ),
    ApiSuccessResponse({ type: AdminOrderDto }),
    orderNotFound(),
  );
}

export function ApiListOrderEventsDocs() {
  return applyDecorators(
    ApiStaffRoute('What was done to an order, and by whom', 'Newest first.'),
    ApiSuccessResponse({ type: OrderEventDto, isArray: true }),
    orderNotFound(),
  );
}
