import { BadRequestException, ConflictException } from '@nestjs/common';
import type { VerifiedActor } from '@app/contracts';
import type { GetActiveFeeUseCase } from '../../../pricing/pricing-core/application/pricing-rule.use-cases';
import type { OrderingRepository } from './ordering.repository';
import type {
  OperationsCancellationControl,
  OrderCancellationRepository,
} from './order-cancellation.repository';
import { OrderCancellationUseCases } from './order-cancellation.use-cases';
import type { RefundDestinationsUseCases } from './refund-destinations.use-cases';
import { cancellationStageOf } from '../domain/pre-lock-cancellation';

const ORDER = '11111111-1111-4111-8111-111111111111';
const REQUEST = '22222222-2222-4222-8222-222222222222';
const RULE = '33333333-3333-4333-8333-333333333333';
const MANAGER = '44444444-4444-4444-8444-444444444444';
const actor = {
  kind: 'USER',
  userId: MANAGER,
  roles: ['MANAGER'],
} as unknown as VerifiedActor;

function setup(fee: jest.Mock) {
  const repository = {
    stageOf: jest.fn().mockResolvedValue('IN_PRODUCTION'),
    begin: jest.fn().mockResolvedValue({ done: { status: 'REJECTED' } }),
    read: jest.fn(),
  };
  const useCases = new OrderCancellationUseCases(
    repository as unknown as OrderCancellationRepository,
    {} as OperationsCancellationControl,
    {} as OrderingRepository,
    {} as RefundDestinationsUseCases,
    { execute: fee } as unknown as GetActiveFeeUseCase,
  );
  return { useCases, repository };
}

const approve = (patch: Record<string, unknown> = {}) => ({
  actor,
  orderId: ORDER,
  requestId: REQUEST,
  decision: 'APPROVE',
  reason: 'Khách đổi ý',
  approvedCost: 0,
  ...patch,
});

describe('pricing rules: cancellation fee', () => {
  it('maps the stage from the lock and the order status', () => {
    expect(cancellationStageOf(true, 'AWAITING_FINAL_CONFIRMATION')).toBe(
      'BEFORE_PRODUCTION_LOCK',
    );
    expect(cancellationStageOf(false, 'IN_PRODUCTION')).toBe('IN_PRODUCTION');
    expect(cancellationStageOf(false, 'READY_FOR_HANDOVER')).toBe(
      'READY_FOR_HANDOVER',
    );
  });

  it('reads the stage rule and passes the fee with the decision', async () => {
    const fee = jest.fn().mockResolvedValue({
      amount: 0,
      pricingRuleId: RULE,
      code: 'c',
      versionNo: 1,
    });
    const { useCases, repository } = setup(fee);
    await useCases.decide(approve());
    expect(fee).toHaveBeenCalledWith({
      ruleType: 'CANCELLATION_FEE',
      scope: 'IN_PRODUCTION',
    });
    expect(repository.begin).toHaveBeenCalledWith(
      expect.objectContaining({
        memoraFault: false,
        fee: { stage: 'IN_PRODUCTION', amount: 0, pricingRuleId: RULE },
      }),
    );
  });

  it('a missing rule blocks the approval with 409', async () => {
    const fee = jest
      .fn()
      .mockRejectedValue(
        new ConflictException(
          'PRICING_RULE_MISSING:CANCELLATION_FEE:IN_PRODUCTION',
        ),
      );
    const { useCases, repository } = setup(fee);
    await expect(useCases.decide(approve())).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(repository.begin).not.toHaveBeenCalled();
  });

  it('a MEMORA fault reads no rule and needs approvedCost 0', async () => {
    const fee = jest.fn();
    const { useCases, repository } = setup(fee);
    await useCases.decide(approve({ memoraFault: true }));
    expect(fee).not.toHaveBeenCalled();
    expect(repository.begin).toHaveBeenCalledWith(
      expect.objectContaining({ memoraFault: true }),
    );
    await expect(
      useCases.decide(
        approve({ memoraFault: true, approvedCost: 50000, costEvidence: 'x' }),
      ),
    ).rejects.toThrow(new BadRequestException('MEMORA_FAULT_COST_NOT_ZERO'));
  });

  it('the staff read shows the live fee, or RULE_MISSING', async () => {
    const fee = jest
      .fn()
      .mockResolvedValue({ amount: 100000, pricingRuleId: RULE });
    const { useCases, repository } = setup(fee);
    repository.read.mockResolvedValue({
      step: 'AWAITING_DECISION',
      cancellationStage: 'READY_FOR_HANDOVER',
    });
    await expect(
      useCases.read({ actor, orderId: ORDER, requestId: REQUEST }),
    ).resolves.toMatchObject({
      suggestedFee: 100000,
      suggestedFeePricingRuleId: RULE,
      suggestedFeeStatus: 'AVAILABLE',
    });
    fee.mockRejectedValue(new ConflictException('PRICING_RULE_MISSING'));
    await expect(
      useCases.read({ actor, orderId: ORDER, requestId: REQUEST }),
    ).resolves.toMatchObject({ suggestedFeeStatus: 'RULE_MISSING' });
  });
});
