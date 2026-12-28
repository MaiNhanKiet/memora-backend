import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { ListGuestIdentityOrdersUseCase } from './order-query.use-cases';
import type {
  OrderingListItemRecord,
  OrderingRepository,
} from './ordering.repository';

// Plan iam-guest-order-sync: read-only list of the pending guest identity's orders.
describe('ListGuestIdentityOrdersUseCase', () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  const guestIdentityId = '22222222-2222-4222-8222-222222222222';
  const primaryId = '33333333-3333-4333-8333-333333333333';

  const record: OrderingListItemRecord = {
    id: '44444444-4444-4444-8444-444444444444',
    orderNo: 'MEM-0001',
    status: 'COMPLETED',
    sourcePlanMode: 'ALL_NONE',
    ownerCustomerIdentityId: guestIdentityId,
    recipientName: 'Guest Buyer',
    ringItemsCount: 2,
    currentQuote: {
      id: '55555555-5555-4555-8555-555555555555',
      quoteNo: 'Q-1',
      quoteType: 'FINAL',
      subtotalAmount: 9_000_000,
      deliveryAmount: 0,
      adjustmentAmount: 0,
      totalAmount: 9_000_000,
      currency: 'VND',
      status: 'ACCEPTED',
    },
    createdAt: new Date('2026-11-01T00:00:00.000Z'),
    updatedAt: new Date('2026-11-02T00:00:00.000Z'),
  };

  let listOrders: jest.Mock;
  let useCase: ListGuestIdentityOrdersUseCase;

  beforeEach(() => {
    listOrders = jest.fn().mockResolvedValue({ items: [record], total: 1 });
    useCase = new ListGuestIdentityOrdersUseCase({
      listOrders,
    } as unknown as OrderingRepository);
  });

  it('lists only the orders owned by the given guest identity', async () => {
    const result = await useCase.execute({
      actor: { userId },
      guestCustomerIdentityId: guestIdentityId,
      page: 2,
      limit: 5,
    });

    // Owner filter is the guest identity only: no guest e-mail / session fallback.
    expect(listOrders).toHaveBeenCalledWith(
      guestIdentityId,
      undefined,
      undefined,
      5,
      5,
    );
    expect(result).toEqual({
      items: [
        expect.objectContaining({
          id: record.id,
          orderNo: 'MEM-0001',
          status: 'COMPLETED',
          itemsCount: 2,
          totalAmount: 9_000_000,
          currency: 'VND',
          createdAt: '2026-11-01T00:00:00.000Z',
        }),
      ],
      total: 1,
      page: 2,
      limit: 5,
    });
  });

  it('rejects an account that already has a customer identity (nothing pending)', async () => {
    await expect(
      useCase.execute({
        actor: { userId, customerIdentityId: primaryId },
        guestCustomerIdentityId: guestIdentityId,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(listOrders).not.toHaveBeenCalled();
  });

  it('rejects a guest actor: only a signed-in user may list', async () => {
    await expect(
      useCase.execute({
        actor: { customerIdentityId: guestIdentityId },
        guestCustomerIdentityId: guestIdentityId,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(listOrders).not.toHaveBeenCalled();
  });

  it('rejects a missing or malformed guest identity id', async () => {
    await expect(
      useCase.execute({
        actor: { userId },
        guestCustomerIdentityId: 'not-a-uuid',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      useCase.execute({ actor: { userId }, guestCustomerIdentityId: '' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(listOrders).not.toHaveBeenCalled();
  });
});
