import type { OrderSummaryItem } from '@app/contracts';
import type { GuestOrderSummaryDto } from '../dto/response/guest-order-sync.response.dto';

/** Plan iam-guest-order-sync 5.3: order code, date, status, total and ring count only. */
export function toGuestOrderSummary(
  item: OrderSummaryItem,
): GuestOrderSummaryDto {
  return {
    id: item.id,
    orderNo: item.orderNo,
    status: item.status,
    totalAmount: item.totalAmount ?? 0,
    currency: item.currency,
    ringCount: item.itemsCount ?? 0,
    createdAt: item.createdAt,
  };
}
