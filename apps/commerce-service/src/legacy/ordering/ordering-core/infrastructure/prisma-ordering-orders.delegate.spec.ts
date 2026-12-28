import { ConflictException } from '@nestjs/common';
import type { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type {
  CreateOrderTransactionInput,
  OrderingDraftRecord,
} from '../application/ordering.repository';
import { PrismaOrderingOrdersDelegate } from './prisma-ordering-orders.delegate';

jest.mock(
  '../../../shared/gemstone-configuration/infrastructure/resolve-gemstone-selections',
  () => ({ resolveGemstoneSelections: jest.fn().mockResolvedValue([]) }),
);
jest.mock(
  '../../../pricing/pricing-core/infrastructure/prisma-pricing.repository',
  () => ({
    estimatePriceInTransaction: jest.fn().mockResolvedValue({
      estimate: {
        breakdown: {
          baseBlankPrice: 5000000,
          resizeFee: 0,
          personalizationFee: 0,
          maintenancePlanFee: 0,
        },
      },
      blankPriceVersionId: 'blank-price-1',
      gemstones: [],
    }),
  }),
);
jest.mock(
  '../../../shared/sellable-stock/infrastructure/find-sellable-stock',
  () => ({
    findSellableStock: jest.fn().mockResolvedValue({
      variants: new Map([['var-1', 5]]),
      gemstoneOptions: new Map(),
    }),
  }),
);
jest.mock(
  '../../../inventory/inventory-core/infrastructure/prisma-certified-gemstone-allocations',
  () => ({
    setCertifiedGemstoneAssignments: jest.fn().mockResolvedValue(true),
    releaseCertifiedGemstoneAssignments: jest.fn(),
  }),
);
jest.mock(
  '../../../shared/order-payment-scheduling/infrastructure/prisma-order-payment-schedule',
  () => ({ scheduleOrderPaymentAction: jest.fn() }),
);

const draft: OrderingDraftRecord = {
  id: 'draft-1',
  cartId: 'cart-1',
  templateVariantId: 'var-1',
  templateCode: 'T1',
  templateName: 'Ring 1',
  materialName: 'Gold',
  targetSize: 12,
  personalizationPackage: 'FINGERPRINT',
  memoryEnabled: false,
  gemstoneConfigJson: [],
  updatedAt: new Date('2026-12-10T08:00:00Z'),
  estimatedPrice: 5000000,
};

function makeTx() {
  return {
    $queryRaw: jest.fn().mockResolvedValue([]),
    carts: { findFirst: jest.fn().mockResolvedValue({ id: 'cart-1' }) },
    gemstone_slots: { findMany: jest.fn().mockResolvedValue([]) },
    ring_design_drafts: {
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    orders: {
      create: jest.fn().mockResolvedValue({
        id: 'order-1',
        created_at: new Date('2026-12-10T09:00:00Z'),
      }),
      update: jest.fn().mockResolvedValue({
        id: 'order-1',
        order_no: 'ORD-1',
        status: 'AWAITING_P1',
        source_plan_mode: 'N/A',
        created_at: new Date('2026-12-10T09:00:00Z'),
      }),
    },
    quotes: { create: jest.fn().mockResolvedValue({ id: 'quote-1' }) },
    ring_items: {
      create: jest.fn().mockResolvedValue({ id: 'ring-1' }),
      update: jest.fn(),
    },
    ring_item_versions: {
      create: jest.fn().mockResolvedValue({ id: 'version-1' }),
    },
    ring_item_version_gemstones: { create: jest.fn() },
    quote_items: { createMany: jest.fn() },
  };
}

function input(expectedTotal: number): CreateOrderTransactionInput {
  return {
    ownerCustomerIdentityId: '33333333-3333-4333-8333-333333333333',
    createdFromCartId: 'cart-1',
    status: 'AWAITING_P1',
    sourcePlanMode: 'N/A',
    fulfillmentMode: 'DELIVERY',
    recipientName: 'Nguyen Van A',
    recipientPhone: '0901234567',
    recipientEmail: 'a@example.com',
    deliveryAddressJson: { city: 'HCM' },
    selectedDrafts: [draft],
    expectedTotal,
  };
}

describe('PrismaOrderingOrdersDelegate.createOrderTransaction expectedTotal', () => {
  function setup() {
    const tx = makeTx();
    const prisma = {
      $transaction: jest.fn((fn: (client: unknown) => Promise<unknown>) =>
        fn(tx),
      ),
    };
    const delegate = new PrismaOrderingOrdersDelegate(
      prisma as unknown as LegacyPrismaService,
    );
    return { tx, delegate };
  }

  it('rejects a different re-priced total with PRICE_CHANGED and writes nothing', async () => {
    const { tx, delegate } = setup();

    await expect(
      delegate.createOrderTransaction(input(4900000)),
    ).rejects.toThrow(new ConflictException('PRICE_CHANGED:5000000'));

    expect(tx.ring_design_drafts.updateMany).not.toHaveBeenCalled();
    expect(tx.orders.create).not.toHaveBeenCalled();
    expect(tx.quotes.create).not.toHaveBeenCalled();
  });

  it('creates the order when the re-priced total matches', async () => {
    const { tx, delegate } = setup();

    const result = await delegate.createOrderTransaction(input(5000000));

    expect(result).toMatchObject({ orderId: 'order-1', totalAmount: 5000000 });
    expect(tx.ring_design_drafts.updateMany).toHaveBeenCalledTimes(1);
    expect(tx.orders.create).toHaveBeenCalledTimes(1);
  });
});
