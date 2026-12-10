import { ConflictException } from '@nestjs/common';
import type { ClaimExecutionContext } from '@app/contracts';
import { ClaimResolutionUseCases } from './claim-resolution.use-cases';

const CLAIM_ID = '3f6c2f0e-5a4b-4c1d-9a8e-1b2c3d4e5f60';
const REQUEST_ID = '8b1d7c52-0f3a-4e6b-b7a9-5c4d3e2f1a00';

type Finance = { hasPendingRefund: boolean; ringRefundSettled: boolean };

function setup(
  context: Partial<ClaimExecutionContext>,
  finance: Finance = { hasPendingRefund: false, ringRefundSettled: true },
) {
  const repository = {
    getContext: jest.fn().mockResolvedValue({
      claimId: CLAIM_ID,
      status: 'RESOLUTION_IN_PROGRESS',
      ...context,
    }),
    closeStandardClaim: jest
      .fn()
      .mockResolvedValue({ claimId: CLAIM_ID, status: 'CLOSED' }),
    close: jest.fn().mockResolvedValue({ claimId: CLAIM_ID, status: 'CLOSED' }),
  };
  const orders = {
    getClaimFinanceStatus: jest.fn().mockResolvedValue(finance),
  };
  const useCases = new ClaimResolutionUseCases(
    repository as never,
    {} as never,
    orders as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
  return { useCases, repository, orders };
}

const request = {
  claimId: CLAIM_ID,
  requestId: REQUEST_ID,
  refundTransactionRef: 'FT123456',
} as never;

describe('ClaimResolutionUseCases.close (B2 refund settlement)', () => {
  it.each([
    ['a refund is still pending', true, false],
    ['the ring refund is not fully succeeded', false, false],
  ])(
    'blocks the legacy RETURN close when %s',
    async (_name, hasPendingRefund, ringRefundSettled) => {
      const { useCases, repository } = setup(
        { processingStatus: 'REFUND_AUTHORIZED' },
        { hasPendingRefund, ringRefundSettled },
      );
      const error = await useCases
        .close(request, 'manager')
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ConflictException);
      expect((error as ConflictException).message).toBe(
        'CLAIM_OBLIGATIONS_PENDING:REFUND_SETTLEMENT',
      );
      expect(repository.closeStandardClaim).not.toHaveBeenCalled();
    },
  );

  it('closes the legacy RETURN claim once the refund is settled', async () => {
    const { useCases, repository, orders } = setup({
      processingStatus: 'REFUND_PENDING',
    });
    await expect(useCases.close(request, 'manager')).resolves.toMatchObject({
      status: 'CLOSED',
    });
    expect(orders.getClaimFinanceStatus).toHaveBeenCalledWith(CLAIM_ID);
    expect(repository.closeStandardClaim).toHaveBeenCalledTimes(1);
  });

  it('keeps the idempotent replay of an already closed claim working', async () => {
    const { useCases, repository, orders } = setup(
      { status: 'CLOSED', processingStatus: 'REFUND_COMPLETED' },
      { hasPendingRefund: false, ringRefundSettled: false },
    );
    await expect(useCases.close(request, 'manager')).resolves.toMatchObject({
      status: 'CLOSED',
    });
    expect(orders.getClaimFinanceStatus).not.toHaveBeenCalled();
    expect(repository.closeStandardClaim).toHaveBeenCalledTimes(1);
  });

  it('does not call Commerce for a legacy WARRANTY claim', async () => {
    const { useCases, repository, orders } = setup({
      processingStatus: 'READY_FOR_HANDBACK',
    });
    await useCases.close(request, 'manager');
    expect(orders.getClaimFinanceStatus).not.toHaveBeenCalled();
    expect(repository.closeStandardClaim).toHaveBeenCalledTimes(1);
  });

  it('leaves the decision-version close unchanged', async () => {
    const { useCases, repository, orders } = setup({
      decisionVersion: 2,
      processingStatus: 'REFUND_AUTHORIZED',
    });
    await useCases.close(request, 'manager');
    expect(repository.closeStandardClaim).not.toHaveBeenCalled();
    expect(orders.getClaimFinanceStatus).toHaveBeenCalledTimes(1);
    expect(repository.close).toHaveBeenCalledWith(
      expect.objectContaining({
        expectedDecisionVersion: 2,
        refundSettled: true,
      }),
    );
  });

  it('still rejects a decision-version close with a pending refund', async () => {
    const { useCases, repository } = setup(
      { decisionVersion: 2 },
      { hasPendingRefund: true, ringRefundSettled: false },
    );
    await expect(useCases.close(request, 'manager')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(repository.close).not.toHaveBeenCalled();
  });
});
