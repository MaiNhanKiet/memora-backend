import type { CustomerIdentity } from '../../generated/prisma/client';
import type { PrismaService } from '../persistence/prisma/prisma.service';
import { CustomerIdentityRepository } from './customer-identity.repository';

// Plan iam-guest-order-sync: sign-in no longer links a guest identity; the sync does.
describe('CustomerIdentityRepository guest order sync', () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  const guestId = '22222222-2222-4222-8222-222222222222';
  const newId = '33333333-3333-4333-8333-333333333333';
  const email = 'Buyer@Example.com';

  let tx: {
    $queryRaw: jest.Mock;
    customerIdentity: {
      findFirst: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      updateMany: jest.Mock;
    };
  };
  let repository: CustomerIdentityRepository;

  beforeEach(() => {
    tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      customerIdentity: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        updateMany: jest.fn(),
      },
    };
    const prisma = {
      $transaction: jest.fn((work: (client: typeof tx) => Promise<unknown>) =>
        work(tx),
      ),
      customerIdentity: tx.customerIdentity,
    };
    repository = new CustomerIdentityRepository(
      prisma as unknown as PrismaService,
    );
  });

  function identity(overrides: Partial<CustomerIdentity>): CustomerIdentity {
    return {
      id: guestId,
      userId: null,
      isPrimaryForUser: false,
      displayName: null,
      contactEmail: 'buyer@example.com',
      contactPhone: null,
      emailVerifiedAt: new Date('2026-11-01T00:00:00.000Z'),
      phoneVerifiedAt: null,
      accountLinkedAt: null,
      status: 'ACTIVE',
      createdAt: new Date('2026-11-01T00:00:00.000Z'),
      updatedAt: new Date('2026-11-01T00:00:00.000Z'),
      ...overrides,
    };
  }

  function ensureInput(deferToGuestSync: boolean) {
    return {
      userId,
      email,
      fullName: 'Buyer',
      phone: null,
      emailVerifiedAt: new Date('2026-12-01T00:00:00.000Z'),
      deferToGuestSync,
      newIdentityId: newId,
    };
  }

  describe('ensurePrimaryForAccount', () => {
    it('self-registered with a verified guest identity: pending, no primary created, nothing linked', async () => {
      tx.customerIdentity.findFirst
        .mockResolvedValueOnce(null) // no primary
        .mockResolvedValueOnce({ id: guestId }); // linkable guest

      const result = await repository.ensurePrimaryForAccount(
        ensureInput(true),
      );

      expect(result).toEqual({
        kind: 'pending_guest_sync',
        guestIdentityId: guestId,
      });
      expect(tx.customerIdentity.create).not.toHaveBeenCalled();
      expect(tx.customerIdentity.updateMany).not.toHaveBeenCalled();
      expect(tx.customerIdentity.findFirst).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: {
            contactEmail: 'buyer@example.com',
            userId: null,
            emailVerifiedAt: { not: null },
            status: 'ACTIVE',
          },
        }),
      );
      expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    });

    it('self-registered without a guest identity: creates a new primary', async () => {
      tx.customerIdentity.findFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null);
      const created = identity({
        id: newId,
        userId,
        isPrimaryForUser: true,
        accountLinkedAt: new Date(),
      });
      tx.customerIdentity.create.mockResolvedValue(created);

      const result = await repository.ensurePrimaryForAccount(
        ensureInput(true),
      );

      expect(result).toEqual({ kind: 'created', identity: created });
      const [createArgs] = tx.customerIdentity.create.mock.calls[0] as [
        { data: Record<string, unknown> },
      ];
      expect(createArgs.data).toMatchObject({
        id: newId,
        userId,
        isPrimaryForUser: true,
        contactEmail: 'buyer@example.com',
      });
      expect(tx.customerIdentity.updateMany).not.toHaveBeenCalled();
    });

    it('admin-created account (D3): never looks for a guest identity, creates a new primary', async () => {
      tx.customerIdentity.findFirst.mockResolvedValueOnce(null);
      tx.customerIdentity.create.mockResolvedValue(
        identity({ id: newId, userId, isPrimaryForUser: true }),
      );

      const result = await repository.ensurePrimaryForAccount(
        ensureInput(false),
      );

      expect(result.kind).toBe('created');
      expect(tx.customerIdentity.findFirst).toHaveBeenCalledTimes(1);
      expect(tx.customerIdentity.updateMany).not.toHaveBeenCalled();
    });

    it('an account that already has a primary (linked since 09/12) is untouched', async () => {
      const primary = identity({ userId, isPrimaryForUser: true });
      tx.customerIdentity.findFirst.mockResolvedValueOnce(primary);

      const result = await repository.ensurePrimaryForAccount(
        ensureInput(true),
      );

      expect(result).toEqual({ kind: 'existing', identity: primary });
      expect(tx.customerIdentity.create).not.toHaveBeenCalled();
      expect(tx.customerIdentity.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('linkPendingGuestAsPrimary', () => {
    it('links the earliest linkable guest of the account email under the email lock', async () => {
      const guest = identity({});
      const linked = identity({
        userId,
        isPrimaryForUser: true,
        accountLinkedAt: new Date(),
      });
      tx.customerIdentity.findFirst
        .mockResolvedValueOnce(null) // no primary
        .mockResolvedValueOnce(guest);
      tx.customerIdentity.updateMany.mockResolvedValue({ count: 1 });
      tx.customerIdentity.findUnique.mockResolvedValue(linked);

      const result = await repository.linkPendingGuestAsPrimary({
        userId,
        email,
      });

      expect(result).toEqual({ kind: 'linked', identity: linked });
      expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
      // Re-checked inside the transaction: same email, unlinked, verified, ACTIVE.
      const [updateArgs] = tx.customerIdentity.updateMany.mock.calls[0] as [
        { where: unknown; data: Record<string, unknown> },
      ];
      expect(updateArgs.where).toEqual({
        id: guestId,
        contactEmail: 'buyer@example.com',
        userId: null,
        emailVerifiedAt: { not: null },
        status: 'ACTIVE',
      });
      expect(updateArgs.data).toMatchObject({ userId, isPrimaryForUser: true });
    });

    it('returns the existing primary and links nothing when the user already has one', async () => {
      const primary = identity({ userId, isPrimaryForUser: true });
      tx.customerIdentity.findFirst.mockResolvedValueOnce(primary);

      const result = await repository.linkPendingGuestAsPrimary({
        userId,
        email,
      });

      expect(result).toEqual({ kind: 'existing', identity: primary });
      expect(tx.customerIdentity.updateMany).not.toHaveBeenCalled();
    });

    it('returns none when the guest identity is gone or was claimed concurrently', async () => {
      tx.customerIdentity.findFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(identity({}));
      tx.customerIdentity.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        repository.linkPendingGuestAsPrimary({ userId, email }),
      ).resolves.toEqual({ kind: 'none' });
    });
  });
});
