import { ConflictException, NotFoundException } from '@nestjs/common';
import type {
  GetSoldRingEntitlementContextResponse,
  PurchasedMaintenancePlan,
  SoldMaintenancePlan,
} from '@app/contracts';
import type { GetFullOrderHandoverUseCase } from '../../../fulfillment/handover/application/get-full-order-handover.use-case';
import type { OrderMilestones } from '../../../shared/order-milestones/order-milestones.port';
import type { MaintenanceRepository } from './maintenance.repository';
import { MaintenanceUseCases } from './maintenance.use-cases';

const orderId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ringItemId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const otherRingId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const handoverId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const claimId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const identityId = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const handedOverAt = new Date('2024-02-28T18:30:00.000Z');

const purchased: SoldMaintenancePlan = {
  ringItemId,
  quoteItemId: '00000000-0000-4000-8000-000000000001',
  planCode: 'POLISHING_3Y',
  planName: 'Polishing 3Y',
  policyVersion: 'POLISHING_3Y_V1',
  durationMonths: 36,
  periodMonths: 12,
  maxCompletedBenefits: 2,
  coveredServices: ['STANDARD_POLISHING'],
  excludedServices: ['RESIZE'],
};

const plan: PurchasedMaintenancePlan = {
  maintenancePlanId: '00000000-0000-4000-8000-000000000002',
  ringItemId,
  planCode: purchased.planCode,
  planName: purchased.planName,
  policyVersion: purchased.policyVersion,
  status: 'ACTIVE',
  startsAt: handedOverAt.toISOString(),
  activatedAt: handedOverAt.toISOString(),
  endsAt: '2027-02-27T18:30:00.000Z',
};

const sale: GetSoldRingEntitlementContextResponse = {
  orderId,
  finalConfirmationId: '00000000-0000-4000-8000-000000000003',
  handedOverAt: handedOverAt.toISOString(),
  items: [
    { ringItemId, ringItemVersionId: '00000000-0000-4000-8000-000000000004' },
    {
      ringItemId: otherRingId,
      ringItemVersionId: '00000000-0000-4000-8000-000000000005',
    },
  ],
  plans: [purchased],
};

describe('MaintenanceUseCases', () => {
  const repository: jest.Mocked<MaintenanceRepository> = {
    list: jest.fn(),
    activate: jest.fn(),
    countActivated: jest.fn(),
    getOwnClaimContext: jest.fn(),
    countUsage: jest.fn(),
  };
  const orders: jest.Mocked<OrderMilestones> = {
    getContext: jest.fn(),
    getOrderNumbers: jest.fn(),
    checkDeliveryPaymentCutoff: jest.fn(),
    switchReturnedDeliveryToPickup: jest.fn(),
    getDeliveryContext: jest.fn(),
    getClaimFinanceStatus: jest.fn(),
    getSoldRingEntitlements: jest.fn(),
    getProductionContext: jest.fn(),
    markProductionStarted: jest.fn(),
    beginRecovery: jest.fn(),
    markReady: jest.fn(),
    complete: jest.fn(),
  };
  const proof = {
    handoverType: 'SALE_PICKUP' as const,
    orderId,
    handoverId,
    completedAt: handedOverAt,
    finalConfirmationId: sale.finalConfirmationId,
    items: sale.items,
  };
  const source: jest.Mocked<
    Pick<GetFullOrderHandoverUseCase, 'executeFullOrderProofForOrder'>
  > = {
    executeFullOrderProofForOrder: jest.fn(),
  };

  const maintenance = new MaintenanceUseCases(repository, orders, source);

  beforeEach(() => {
    jest.resetAllMocks();
    orders.getSoldRingEntitlements.mockResolvedValue(sale);
    source.executeFullOrderProofForOrder.mockResolvedValue(proof);
  });

  it('activates only the purchased quote line from a two-ring pickup', async () => {
    repository.activate.mockResolvedValueOnce([{ plan, created: true }]);
    await maintenance.activateAfterHandover(orderId, handoverId);
    expect(repository.activate.mock.calls[0]?.slice(0, 4)).toEqual([
      orderId,
      handoverId,
      handedOverAt,
      [purchased],
    ]);
  });

  it('rejects activation when the proof has a different ring version', async () => {
    source.executeFullOrderProofForOrder.mockResolvedValueOnce({
      ...proof,
      items: sale.items.map((item) => ({
        ...item,
        ringItemVersionId: claimId,
      })),
    });
    await expect(
      maintenance.activateAfterHandover(orderId, handoverId),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(repository.activate.mock.calls).toHaveLength(0);
  });

  it('returns the existing plan on a manual retry and rejects a ring without a plan', async () => {
    repository.activate.mockResolvedValueOnce([{ plan, created: false }]);
    await expect(maintenance.ensureForRing(ringItemId)).resolves.toEqual({
      plan,
      created: false,
    });
    orders.getSoldRingEntitlements.mockResolvedValueOnce({
      ...sale,
      plans: [],
    });
    await expect(maintenance.ensureForRing(otherRingId)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(repository.activate.mock.calls).toHaveLength(1);
  });

  it('reports completion only after the sold plan is recorded', async () => {
    repository.countActivated.mockResolvedValueOnce(0).mockResolvedValueOnce(1);
    await expect(
      maintenance.getActivationStatus(orderId, handoverId),
    ).resolves.toBe('PENDING');
    await expect(
      maintenance.getActivationStatus(orderId, handoverId),
    ).resolves.toBe('COMPLETED');
  });

  it('charges usage to the anniversary period at claim submission in Ho Chi Minh City', async () => {
    const submittedAt = new Date('2025-02-27T18:29:59.000Z');
    repository.getOwnClaimContext.mockResolvedValueOnce({
      submittedAt,
      ringItemId,
      record: { plan, coverage: purchased },
    });
    repository.countUsage.mockResolvedValueOnce({
      used: 1,
      reserved: 1,
      totalUsed: 1,
      totalReserved: 1,
      reservedForClaim: false,
    });
    const result = await maintenance.getClaimEligibility(
      claimId,
      identityId,
      'STANDARD_POLISHING',
    );
    expect(repository.getOwnClaimContext.mock.calls).toEqual([
      [claimId, identityId],
    ]);
    expect(repository.countUsage.mock.calls).toEqual([
      [
        plan.maintenancePlanId,
        claimId,
        handedOverAt,
        new Date('2025-02-27T18:30:00.000Z'),
      ],
    ]);
    expect(result).toMatchObject({
      eligible: false,
      reason: 'QUOTA_EXHAUSTED',
      used: 1,
      reserved: 1,
      remaining: 0,
    });
  });

  it('does not read plan usage if the claim is outside the caller identity', async () => {
    repository.getOwnClaimContext.mockRejectedValueOnce(
      new NotFoundException('Claim not found'),
    );
    await expect(
      maintenance.getClaimEligibility(claimId, identityId),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(repository.countUsage.mock.calls).toHaveLength(0);
  });
});
