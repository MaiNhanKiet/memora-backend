import { Injectable } from '@nestjs/common';
import { Prisma, type CustomerIdentity } from '../../generated/prisma/client';
import { PrismaService } from '../persistence/prisma/prisma.service';

export type LinkGuestIdentityResult =
  | { kind: 'linked'; identity: CustomerIdentity }
  | { kind: 'missing' }
  | { kind: 'unverified' }
  | { kind: 'already_linked' }
  | { kind: 'primary_conflict' };

export type EnsurePrimaryIdentityResult =
  | { kind: 'existing'; identity: CustomerIdentity }
  | { kind: 'created'; identity: CustomerIdentity }
  /** Plan `iam-guest-order-sync`: the customer must sync this guest identity first. */
  | { kind: 'pending_guest_sync'; guestIdentityId: string };

export type EnsurePrimaryIdentityInput = {
  userId: string;
  email: string;
  fullName: string;
  phone: string | null;
  emailVerifiedAt: Date;
  /**
   * Self-registered accounts with an earlier guest identity on the same email wait for
   * the customer to sync it (plan `iam-guest-order-sync`). Admin-created accounts never
   * do (D3): they always get a new primary.
   */
  deferToGuestSync: boolean;
  newIdentityId: string;
};

export type LinkPendingGuestResult =
  | { kind: 'linked'; identity: CustomerIdentity }
  | { kind: 'existing'; identity: CustomerIdentity }
  | { kind: 'none' };

const GUEST_IDENTITY_LOCK_NAMESPACE = 'memora:guest-identity:';

@Injectable()
export class CustomerIdentityRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string): Promise<CustomerIdentity | null> {
    return this.prisma.customerIdentity.findUnique({
      where: { id },
    });
  }

  findByUserId(userId: string): Promise<CustomerIdentity[]> {
    return this.prisma.customerIdentity.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    });
  }

  findPrimaryByUserId(userId: string): Promise<CustomerIdentity | null> {
    return this.prisma.customerIdentity.findFirst({
      where: {
        userId,
        isPrimaryForUser: true,
      },
    });
  }

  /**
   * Earliest-created active, email-verified guest identity (never linked to a
   * user) for a contact email. `contact_email` is CITEXT, so equality is
   * case-insensitive. Read-only: the pending guest order sync state of an
   * account is derived from it (plan `iam-guest-order-sync`).
   */
  findEarliestLinkableGuestByEmail(
    contactEmail: string,
  ): Promise<CustomerIdentity | null> {
    return this.prisma.customerIdentity.findFirst({
      where: linkableGuestWhere(contactEmail.trim().toLowerCase()),
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  /**
   * Atomically resolves the identity a verified guest email should use: the
   * earliest ACTIVE, email-verified guest identity (user_id NULL), or a newly
   * created verified one. A transaction-scoped Postgres advisory lock keyed on
   * the normalized email serializes concurrent first-time confirmations so one
   * email never ends up with two guest identities. The lock is released on
   * commit/rollback. Callers must only invoke this after the OTP was verified.
   */
  resolveOrCreateVerifiedGuestByEmail(
    contactEmail: string,
    newIdentityId: string,
  ): Promise<CustomerIdentity> {
    const email = contactEmail.trim().toLowerCase();
    const lockKey = `${GUEST_IDENTITY_LOCK_NAMESPACE}${email}`;
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${lockKey}::text, 0))`;
      const existing = await tx.customerIdentity.findFirst({
        where: {
          contactEmail: email,
          userId: null,
          emailVerifiedAt: { not: null },
          status: 'ACTIVE',
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      if (existing !== null) {
        return existing;
      }
      return tx.customerIdentity.create({
        data: {
          id: newIdentityId,
          contactEmail: email,
          userId: null,
          isPrimaryForUser: false,
          emailVerifiedAt: new Date(),
          status: 'ACTIVE',
        },
      });
    });
  }

  /**
   * Gives a session-issuing CUSTOMER account a primary identity (plan
   * `iam-primary-customer-identity`, decision C, changed by plan
   * `iam-guest-order-sync`). Under the same per-email advisory lock as
   * `resolveOrCreateVerifiedGuestByEmail`: a self-registered account whose email
   * has an ACTIVE, email-verified, unlinked guest identity gets no primary and is
   * reported `pending_guest_sync` (the customer links it with
   * `linkPendingGuestAsPrimary`); otherwise a new primary identity is created. A
   * concurrent session that already created the primary wins: the unique index
   * on one primary per user raises P2002 and the existing primary is returned.
   */
  async ensurePrimaryForAccount(
    input: EnsurePrimaryIdentityInput,
  ): Promise<EnsurePrimaryIdentityResult> {
    const email = input.email.trim().toLowerCase();
    const lockKey = `${GUEST_IDENTITY_LOCK_NAMESPACE}${email}`;
    try {
      return await this.prisma.$transaction(
        async (tx): Promise<EnsurePrimaryIdentityResult> => {
          await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${lockKey}::text, 0))`;
          const primary = await tx.customerIdentity.findFirst({
            where: { userId: input.userId, isPrimaryForUser: true },
          });
          if (primary !== null) {
            return { kind: 'existing', identity: primary };
          }
          if (input.deferToGuestSync) {
            const guest = await tx.customerIdentity.findFirst({
              where: linkableGuestWhere(email),
              orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
              select: { id: true },
            });
            if (guest !== null) {
              return { kind: 'pending_guest_sync', guestIdentityId: guest.id };
            }
          }
          const created = await tx.customerIdentity.create({
            data: {
              id: input.newIdentityId,
              userId: input.userId,
              isPrimaryForUser: true,
              displayName: input.fullName,
              contactEmail: email,
              contactPhone: input.phone,
              emailVerifiedAt: input.emailVerifiedAt,
              accountLinkedAt: new Date(),
              status: 'ACTIVE',
            },
          });
          return { kind: 'created', identity: created };
        },
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const primary = await this.findPrimaryByUserId(input.userId);
        if (primary !== null) {
          return { kind: 'existing', identity: primary };
        }
      }
      throw error;
    }
  }

  /**
   * Guest order sync (plan `iam-guest-order-sync`): links the earliest ACTIVE,
   * email-verified, unlinked guest identity of the account email as the user's
   * primary. Runs under the same per-email advisory lock as
   * `ensurePrimaryForAccount` and re-checks every condition inside the
   * transaction, so a concurrent sign-in, sync or guest verification cannot link
   * a second identity. `existing` means the user already has a primary.
   */
  async linkPendingGuestAsPrimary(input: {
    userId: string;
    email: string;
  }): Promise<LinkPendingGuestResult> {
    const email = input.email.trim().toLowerCase();
    const lockKey = `${GUEST_IDENTITY_LOCK_NAMESPACE}${email}`;
    try {
      return await this.prisma.$transaction(
        async (tx): Promise<LinkPendingGuestResult> => {
          await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${lockKey}::text, 0))`;
          const primary = await tx.customerIdentity.findFirst({
            where: { userId: input.userId, isPrimaryForUser: true },
          });
          if (primary !== null) {
            return { kind: 'existing', identity: primary };
          }
          const linked = await this.claimEarliestVerifiedGuest(
            tx,
            email,
            input.userId,
          );
          return linked === null
            ? { kind: 'none' }
            : { kind: 'linked', identity: linked };
        },
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const primary = await this.findPrimaryByUserId(input.userId);
        if (primary !== null) {
          return { kind: 'existing', identity: primary };
        }
      }
      throw error;
    }
  }

  create(
    data: Prisma.CustomerIdentityUncheckedCreateInput,
  ): Promise<CustomerIdentity> {
    return this.prisma.customerIdentity.create({ data });
  }

  async linkVerifiedGuestAsPrimary(
    identityId: string,
    userId: string,
  ): Promise<LinkGuestIdentityResult> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const primary = await tx.customerIdentity.findFirst({
          where: { userId, isPrimaryForUser: true },
        });
        if (primary !== null) {
          return { kind: 'primary_conflict' };
        }
        const current = await tx.customerIdentity.findUnique({
          where: { id: identityId },
        });
        if (current === null) {
          return { kind: 'missing' };
        }
        if (current.emailVerifiedAt === null) {
          return { kind: 'unverified' };
        }
        if (current.userId !== null) {
          return { kind: 'already_linked' };
        }
        const claimed = await tx.customerIdentity.updateMany({
          where: {
            id: identityId,
            userId: null,
            emailVerifiedAt: { not: null },
          },
          data: {
            userId,
            isPrimaryForUser: true,
            accountLinkedAt: new Date(),
          },
        });
        if (claimed.count !== 1) {
          const again = await tx.customerIdentity.findUnique({
            where: { id: identityId },
          });
          if (again === null) {
            return { kind: 'missing' };
          }
          if (again.userId !== null) {
            return { kind: 'already_linked' };
          }
          return { kind: 'primary_conflict' };
        }
        const linked = await tx.customerIdentity.findUnique({
          where: { id: identityId },
        });
        if (linked === null || linked.accountLinkedAt === null) {
          return { kind: 'missing' };
        }
        return { kind: 'linked', identity: linked };
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        return { kind: 'primary_conflict' };
      }
      throw error;
    }
  }

  updateById(
    id: string,
    data: Prisma.CustomerIdentityUncheckedUpdateInput,
  ): Promise<CustomerIdentity> {
    return this.prisma.customerIdentity.update({
      where: { id },
      data,
    });
  }

  /** MF01-BR07 order: earliest-created ACTIVE, email-verified guest identity. */
  private async claimEarliestVerifiedGuest(
    tx: Prisma.TransactionClient,
    email: string,
    userId: string,
  ): Promise<CustomerIdentity | null> {
    const guest = await tx.customerIdentity.findFirst({
      where: linkableGuestWhere(email),
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    if (guest === null) {
      return null;
    }
    const claimed = await tx.customerIdentity.updateMany({
      where: { ...linkableGuestWhere(email), id: guest.id },
      data: { userId, isPrimaryForUser: true, accountLinkedAt: new Date() },
    });
    if (claimed.count !== 1) {
      return null;
    }
    return tx.customerIdentity.findUnique({ where: { id: guest.id } });
  }
}

/** A guest identity the account with this (normalized) email may link. */
function linkableGuestWhere(email: string): Prisma.CustomerIdentityWhereInput {
  return {
    contactEmail: email,
    userId: null,
    emailVerifiedAt: { not: null },
    status: 'ACTIVE',
  };
}
