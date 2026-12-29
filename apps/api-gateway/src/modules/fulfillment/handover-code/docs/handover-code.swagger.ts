import { applyDecorators } from '@nestjs/common';
import { ApiConflictResponse } from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  ApiBuyerRoute,
  orderNotFound,
} from '../../../ordering/checkout-orders/docs/checkout-orders.swagger';
import { HandoverCodeDto } from '../dto/handover-code.response.dto';

export function ApiGetHandoverCodeDocs() {
  return applyDecorators(
    ApiBuyerRoute(
      'The code for the shipper',
      'Only while the rings are on their way. The same one each time, until the store makes a new one. Nobody else sees it, so do not keep it.',
      '`DELIVERY_CODES_UNAVAILABLE`: try again',
    ),
    ApiSuccessResponse({ type: HandoverCodeDto }),
    orderNotFound(),
    ApiConflictResponse({
      description:
        '`DELIVERY_NOT_ON_THE_WAY`: the shipper has not left, or the delivery is over',
    }),
  );
}
