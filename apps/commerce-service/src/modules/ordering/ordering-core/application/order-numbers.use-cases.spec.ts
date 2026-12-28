import { BadRequestException } from '@nestjs/common';
import type { OrderHandoverRepository } from './order-handover.repository';
import {
  OrderHandoverUseCases,
  type OperationsOrderProofs,
} from './order-handover.use-cases';

const A = 'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA';

function setup() {
  const repository = {
    getOrderNumbers: jest
      .fn()
      .mockResolvedValue([{ orderId: A.toLowerCase(), orderNo: 'ORD-1' }]),
  };
  const useCases = new OrderHandoverUseCases(
    repository as unknown as OrderHandoverRepository,
    {} as OperationsOrderProofs,
  );
  return { useCases, repository };
}

describe('D-GAP-02 GetOrderNumbers', () => {
  it('reads each id once, lowercased', async () => {
    const { useCases, repository } = setup();
    await expect(
      useCases.getOrderNumbers({ orderIds: [A, A.toLowerCase()] }),
    ).resolves.toEqual({
      items: [{ orderId: A.toLowerCase(), orderNo: 'ORD-1' }],
    });
    expect(repository.getOrderNumbers).toHaveBeenCalledWith([A.toLowerCase()]);
  });

  it('answers an empty list without a query', async () => {
    const { useCases, repository } = setup();
    await expect(useCases.getOrderNumbers({ orderIds: [] })).resolves.toEqual({
      items: [],
    });
    expect(repository.getOrderNumbers).not.toHaveBeenCalled();
  });

  it('refuses a non-UUID id and more than 200 ids', async () => {
    const { useCases } = setup();
    await expect(
      useCases.getOrderNumbers({ orderIds: ['x'] }),
    ).rejects.toBeInstanceOf(BadRequestException);
    const many = Array.from(
      { length: 201 },
      (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    );
    await expect(
      useCases.getOrderNumbers({ orderIds: many }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
