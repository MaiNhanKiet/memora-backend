import { ConflictException } from '@nestjs/common';
import { CART_ALREADY_CLAIMED, CART_CLAIM_IN_PROGRESS } from '@app/contracts';
import type { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type { CartDraftRecord } from '../application/cart.repository';
import { PrismaCartRepository } from './prisma-cart.repository';

jest.mock(
  '../../../pricing/pricing-core/infrastructure/prisma-pricing.repository',
  () => ({
    estimatePriceInTransaction: jest.fn().mockResolvedValue({
      estimate: {
        estimatedTotal: 5000000,
        currency: 'VND',
        gemstoneLineItems: [],
      },
    }),
  }),
);

const USER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_USER_ID = '44444444-4444-4444-8444-444444444444';
const GUEST_ID = '22222222-2222-4222-8222-222222222222';
const GUEST_CART_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER_CART_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CLAIMED_AT = new Date('2026-12-10T09:00:00Z');

const STORED = {
  drafts: [
    {
      sourceDraftId: 'draft-1',
      draftId: 'draft-1',
      previousEstimatedPrice: 4900000,
      estimatedPrice: 5000000,
      priceChanged: true,
    },
  ],
  issues: [],
};

type QueryRaw = (
  strings: TemplateStringsArray,
  ...values: unknown[]
) => unknown;

function guestDraftRow() {
  return {
    id: 'draft-1',
    cart_id: GUEST_CART_ID,
    owner_user_id: null,
    guest_session_id: GUEST_ID,
    template_variant_id: 'var-1',
    target_size: 12,
    personalization_package: 'NONE',
    memory_enabled: false,
    gemstone_config_json: {},
    estimated_price: 4900000,
    currency: 'VND',
    estimated_price_at: null,
    status: 'IN_CART',
    created_at: CLAIMED_AT,
    updated_at: CLAIMED_AT,
    template_variants: null,
  };
}

function setup(options: {
  guestCart?: Record<string, unknown> | null;
  claimed?: Record<string, unknown> | null;
  claimLockFree?: boolean;
  writeCart?: Record<string, unknown> | null;
}) {
  const queryRaw = jest.fn<unknown, Parameters<QueryRaw>>((strings) =>
    strings.join('?').includes('pg_try_advisory_xact_lock_shared')
      ? [{ locked: options.claimLockFree ?? true }]
      : [],
  );
  const tx = {
    $queryRaw: queryRaw,
    carts: {
      findFirst: jest.fn(({ where }: { where: Record<string, unknown> }) => {
        if (where.claimed_at) return options.claimed ?? null;
        if (where.user_id) return { id: USER_CART_ID, ring_design_drafts: [] };
        if (where.guest_session_id) return options.guestCart ?? null;
        return { id: where.id };
      }),
      findUnique: jest.fn().mockResolvedValue(options.writeCart ?? null),
      updateMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    ring_design_drafts: {
      update: jest.fn(),
      create: jest.fn(),
      delete: jest.fn(),
      findUnique: jest.fn(),
    },
  };
  const prisma = {
    $transaction: jest.fn((fn: (client: unknown) => Promise<unknown>) =>
      fn(tx),
    ),
  };
  return {
    tx,
    queryRaw,
    repository: new PrismaCartRepository(
      prisma as unknown as LegacyPrismaService,
    ),
  };
}

const claimedGuestCart = {
  id: GUEST_CART_ID,
  guest_session_id: GUEST_ID,
  claimed_at: CLAIMED_AT,
  ring_design_drafts: [],
};

describe('PrismaCartRepository guest cart claim (FE review 10/12 item 02)', () => {
  it('records the claim markers and the moved drafts on the guest cart', async () => {
    const { tx, queryRaw, repository } = setup({
      guestCart: {
        id: GUEST_CART_ID,
        guest_session_id: GUEST_ID,
        claimed_at: null,
        expires_at: null,
        ring_design_drafts: [guestDraftRow()],
      },
    });

    const result = await repository.claimGuestCart(USER_ID, GUEST_ID);

    expect(result).toEqual({ cartId: USER_CART_ID, ...STORED });
    const firstLock = queryRaw.mock.calls[0];
    expect(firstLock[0].join('?')).toContain('pg_advisory_xact_lock');
    expect(firstLock[1]).toBe(`cart:guest-claim:${GUEST_ID}`);
    expect(tx.carts.update).toHaveBeenCalledTimes(1);
    expect(tx.carts.update.mock.calls[0]).toMatchObject([
      {
        where: { id: GUEST_CART_ID },
        data: {
          claimed_by_user_id: USER_ID,
          claimed_into_cart_id: USER_CART_ID,
          claimed_drafts_json: STORED,
        },
      },
    ]);
  });

  it('returns the stored result when the same user repeats the claim', async () => {
    const { tx, repository } = setup({
      guestCart: claimedGuestCart,
      claimed: {
        claimed_by_user_id: USER_ID,
        claimed_into_cart_id: USER_CART_ID,
        claimed_drafts_json: STORED,
      },
    });

    await expect(repository.claimGuestCart(USER_ID, GUEST_ID)).resolves.toEqual(
      { cartId: USER_CART_ID, ...STORED },
    );
    expect(tx.carts.create).not.toHaveBeenCalled();
    expect(tx.carts.update).not.toHaveBeenCalled();
    expect(tx.ring_design_drafts.update).not.toHaveBeenCalled();
  });

  it('refuses a claim of the same guest session by another user', async () => {
    const { tx, repository } = setup({
      guestCart: claimedGuestCart,
      claimed: {
        claimed_by_user_id: USER_ID,
        claimed_into_cart_id: USER_CART_ID,
        claimed_drafts_json: STORED,
      },
    });

    await expect(
      repository.claimGuestCart(OTHER_USER_ID, GUEST_ID),
    ).rejects.toThrow(ConflictException);
    await expect(
      repository.claimGuestCart(OTHER_USER_ID, GUEST_ID),
    ).rejects.toThrow(new RegExp(`^${CART_ALREADY_CLAIMED}`));
    expect(tx.carts.update).not.toHaveBeenCalled();
  });

  it('does not mark an empty guest cart', async () => {
    const { tx, repository } = setup({
      guestCart: { ...claimedGuestCart, claimed_at: null },
    });

    await expect(repository.claimGuestCart(USER_ID, GUEST_ID)).resolves.toEqual(
      { cartId: USER_CART_ID, drafts: [], issues: [] },
    );
    expect(tx.carts.update).not.toHaveBeenCalled();
  });
});

describe('PrismaCartRepository guest draft writes during and after a claim', () => {
  const guestDraft = {
    id: 'draft-1',
    cartId: GUEST_CART_ID,
    guestSessionId: GUEST_ID,
    updatedAt: CLAIMED_AT,
  } as CartDraftRecord;
  const guest = { guestSessionId: GUEST_ID };
  const createInput = {
    cartId: GUEST_CART_ID,
    guestSessionId: GUEST_ID,
    templateVariantId: 'var-1',
    targetSize: 12,
    gemstoneConfigJson: {},
    personalizationPackage: 'NONE',
    memoryEnabled: false,
    estimatedPrice: 5000000,
    currency: 'VND',
  };

  const writes = {
    create: (repository: PrismaCartRepository) =>
      repository.createDraft(createInput),
    update: (repository: PrismaCartRepository) =>
      repository.updateDraft(
        'draft-1',
        { targetSize: 13 },
        guest,
        GUEST_CART_ID,
      ),
    delete: (repository: PrismaCartRepository) =>
      repository.deleteDraft(guestDraft, guest),
  };

  it.each(Object.keys(writes) as (keyof typeof writes)[])(
    '%s returns 409 CART_CLAIM_IN_PROGRESS while the claim runs',
    async (write) => {
      const { tx, repository } = setup({ claimLockFree: false });

      await expect(writes[write](repository)).rejects.toThrow(
        new RegExp(`^${CART_CLAIM_IN_PROGRESS}`),
      );
      expect(tx.ring_design_drafts.create).not.toHaveBeenCalled();
      expect(tx.ring_design_drafts.update).not.toHaveBeenCalled();
      expect(tx.ring_design_drafts.delete).not.toHaveBeenCalled();
    },
  );

  it.each(Object.keys(writes) as (keyof typeof writes)[])(
    '%s returns 409 CART_ALREADY_CLAIMED on a claimed guest cart',
    async (write) => {
      const { tx, repository } = setup({
        writeCart: { claimed_at: CLAIMED_AT },
      });

      await expect(writes[write](repository)).rejects.toThrow(
        new RegExp(`^${CART_ALREADY_CLAIMED}`),
      );
      expect(tx.ring_design_drafts.create).not.toHaveBeenCalled();
      expect(tx.ring_design_drafts.update).not.toHaveBeenCalled();
      expect(tx.ring_design_drafts.delete).not.toHaveBeenCalled();
    },
  );

  it('leaves account cart writes unguarded', async () => {
    const { tx, queryRaw, repository } = setup({ claimLockFree: false });

    await expect(
      repository.updateDraft(
        'draft-1',
        { targetSize: 13 },
        { userId: USER_ID },
        USER_CART_ID,
      ),
    ).rejects.toThrow('The draft is no longer in the cart');
    expect(
      queryRaw.mock.calls.some(([strings]) =>
        strings.join('?').includes('pg_try_advisory_xact_lock_shared'),
      ),
    ).toBe(false);
    expect(tx.carts.findUnique).not.toHaveBeenCalled();
  });
});
