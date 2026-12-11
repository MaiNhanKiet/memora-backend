import { BadRequestException, ConflictException } from '@nestjs/common';
import type { PricingRepository } from './pricing.repository';
import {
  CreatePricingRuleUseCase,
  DeletePricingRuleUseCase,
  GetActiveFeeUseCase,
  ListPricingRulesUseCase,
} from './pricing-rule.use-cases';

const RULE = '11111111-1111-4111-8111-111111111111';
const record = {
  id: RULE,
  ruleType: 'REDELIVERY_FEE',
  code: 'RDL-CUSTOMER_AT_FAULT',
  name: 'Customer fault',
  redeliveryReason: 'CUSTOMER_AT_FAULT',
  configJson: { base_fee: 30000 },
  versionNo: 1,
  status: 'ACTIVE',
  createdAt: new Date('2026-12-11T00:00:00.000Z'),
};

function repo(patch: Partial<Record<keyof PricingRepository, jest.Mock>>) {
  return patch as unknown as PricingRepository;
}

describe('pricing rules: create checks (PR-05/PR-06)', () => {
  const create = (repository: PricingRepository) =>
    new CreatePricingRuleUseCase(repository);

  it('rejects a scope outside the approved list and a config other than { base_fee }', async () => {
    const repository = repo({
      getLatestVersionNoForPricingRule: jest.fn().mockResolvedValue(0),
      createPricingRule: jest.fn().mockResolvedValue(record),
    });
    await expect(
      create(repository).execute({
        ruleType: 'REDELIVERY_FEE',
        code: 'RDL-X',
        name: 'x',
        redeliveryReason: 'CUSTOMER_ABSENT',
        configJson: JSON.stringify({ base_fee: 1 }),
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      create(repository).execute({
        ruleType: 'DELIVERY_FEE',
        code: 'DEL-STORE_AREA',
        name: 'x',
        deliveryZoneCode: 'STORE_AREA',
        configJson: JSON.stringify({ base_fee: 0, percent: 5 }),
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      create(repository).execute({
        ruleType: 'DELIVERY_FEE',
        code: 'DEL-STORE_AREA',
        name: 'x',
        deliveryZoneCode: 'STORE_AREA',
        configJson: JSON.stringify({ base_fee: 0 }),
      }),
    ).resolves.toMatchObject({ id: RULE });
  });

  it('PR-10: an unknown status filter is a 400', async () => {
    const list = new ListPricingRulesUseCase(
      repo({ findPricingRules: jest.fn() }),
    );
    await expect(list.execute({ status: 'INACTIVE' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

describe('pricing rules: delete draft (PR-07)', () => {
  it('maps a non-draft rule to 409 PRICING_RULE_NOT_DRAFT', async () => {
    const remove = new DeletePricingRuleUseCase(
      repo({
        deleteDraftPricingRule: jest
          .fn()
          .mockRejectedValue(new Error('PRICING_RULE_NOT_DRAFT')),
      }),
    );
    await expect(remove.execute({ ruleId: RULE })).rejects.toThrow(
      new ConflictException('PRICING_RULE_NOT_DRAFT'),
    );
  });
});

describe('pricing rules: GetActiveFee', () => {
  it('returns base_fee of the ACTIVE rule; a missing rule is 409 PRICING_RULE_MISSING', async () => {
    const found = new GetActiveFeeUseCase(
      repo({ findActiveScopedRule: jest.fn().mockResolvedValue(record) }),
    );
    await expect(
      found.execute({ ruleType: 'REDELIVERY_FEE', scope: 'CUSTOMER_AT_FAULT' }),
    ).resolves.toEqual({
      pricingRuleId: RULE,
      code: 'RDL-CUSTOMER_AT_FAULT',
      versionNo: 1,
      amount: 30000,
    });
    const missing = new GetActiveFeeUseCase(
      repo({ findActiveScopedRule: jest.fn().mockResolvedValue(undefined) }),
    );
    await expect(
      missing.execute({ ruleType: 'DELIVERY_FEE', scope: 'STORE_AREA' }),
    ).rejects.toThrow(
      new ConflictException('PRICING_RULE_MISSING:DELIVERY_FEE:STORE_AREA'),
    );
  });
});
