import type { OrderingGrpcClient } from '../../clients/ordering-grpc.client';
import type { PickupHandoverGrpcClient } from '../../../fulfillment/clients/pickup-handover-grpc.client';
import type { AdminPickupFollowUpService } from '../services/admin-pickup-follow-up.service';
import { AdminOrdersController } from './admin-orders.controller';

const ORDER = '11111111-1111-4111-8111-111111111111';
const QUOTE = '22222222-2222-4222-8222-222222222222';

describe('admin-quote-detail: GET /admin/orders/{orderId}/quotes/{quoteId}', () => {
  it('reads the quote without an actor and hides who rejected it', async () => {
    const getOrderQuoteById = jest.fn().mockResolvedValue({
      id: QUOTE,
      orderId: ORDER,
      quoteType: 'FINAL',
      status: 'REJECTED',
      items: [{ componentType: 'RING_BLANK', lineAmount: 1000000 }],
      rejectedByCustomerIdentityId: 'customer-1',
    });
    const controller = new AdminOrdersController(
      { getOrderQuoteById } as unknown as OrderingGrpcClient,
      {} as AdminPickupFollowUpService,
      {} as PickupHandoverGrpcClient,
    );
    const quote = await controller.getAdminOrderQuote(ORDER, QUOTE);
    expect(getOrderQuoteById).toHaveBeenCalledWith({
      orderId: ORDER,
      quoteId: QUOTE,
    });
    expect(quote).toMatchObject({
      id: QUOTE,
      items: [{ lineAmount: 1000000 }],
    });
    expect(quote).not.toHaveProperty('rejectedByCustomerIdentityId');
  });
});
