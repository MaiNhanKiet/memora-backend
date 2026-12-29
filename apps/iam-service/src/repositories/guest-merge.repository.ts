import { Injectable } from '@nestjs/common';
import { Prisma, type User } from '../../generated/prisma/client';
import { PrismaService } from '../persistence/prisma/prisma.service';

/** What a guest profile owns, shown to the customer before they agree to the merge. */
export type GuestDataSummary = {
  orderCount: number;
  designCount: number;
  claimCount: number;
};

/** Rows moved per table; the only merge data the audit event may hold. */
export type GuestMergeCounts = {
  ringDesigns: number;
  orders: number;
  engravingSources: number;
  payments: number;
  claims: number;
  notifications: number;
  notificationsDropped: number;
  chatMessages: number;
  assets: number;
  auditEvents: number;
};

type LockedUser = {
  id: string;
  accountType: string;
  status: string;
  phone: string | null;
  phoneVerified: boolean;
};

/**
 * The single approved exception to schema ownership (docs/plans/active/iam-v3-auth.md
 * section 3.4): when a customer proves the phone of a guest profile, IAM moves the guest's
 * rows in the other schemas of `memora_v3`, because the move and the deletion of the guest
 * must be one transaction. `UserRepository.upgradeGuest` uses `moveGuestData` for the same
 * reason. Keep every cross-schema statement of IAM in this file. A new table that points to a
 * customer in `iam.users` needs a line in `moveGuestData`: until then its foreign key makes
 * the merge fail and roll back, it never loses data.
 */
@Injectable()
export class GuestMergeRepository {
  constructor(private readonly prisma: PrismaService) {}

  async summarizeGuestData(guestUserId: string): Promise<GuestDataSummary> {
    const [row] = await this.prisma.$queryRaw<GuestDataSummary[]>`
      SELECT
        (SELECT count(*)::int FROM ordering.orders
          WHERE customer_id = ${guestUserId}::uuid) AS "orderCount",
        (SELECT count(*)::int FROM design.ring_designs
          WHERE customer_id = ${guestUserId}::uuid) AS "designCount",
        (SELECT count(*)::int FROM after_sales.claims
          WHERE requester_user_id = ${guestUserId}::uuid) AS "claimCount"
    `;
    return row ?? { orderCount: 0, designCount: 0, claimCount: 0 };
  }

  /**
   * Moves everything of the guest to the account, deletes the guest and gives the account the
   * verified phone. Returns null, with nothing changed, when either row is no longer what the
   * caller saw (locked, upgraded, merged by another request, or the phone moved on).
   */
  merge(input: {
    guestUserId: string;
    accountUserId: string;
    phone: string;
  }): Promise<{ user: User; counts: GuestMergeCounts } | null> {
    const { guestUserId, accountUserId, phone } = input;
    return this.prisma.$transaction(async (tx) => {
      const locked = await lockUsers(tx, [guestUserId, accountUserId]);
      const guest = locked.find((user) => user.id === guestUserId);
      const account = locked.find((user) => user.id === accountUserId);
      if (
        guest?.accountType !== 'GUEST' ||
        guest.status !== 'ACTIVE' ||
        !guest.phoneVerified ||
        guest.phone !== phone ||
        account?.accountType !== 'REGISTERED' ||
        account.status !== 'ACTIVE'
      ) {
        return null;
      }

      const counts = await moveGuestData(tx, guestUserId, accountUserId);
      // A row that still points to the guest fails here (foreign key) and undoes the move.
      await tx.$executeRaw`DELETE FROM iam.users WHERE id = ${guestUserId}::uuid`;
      const user = await tx.user.update({
        where: { id: accountUserId },
        data: { phone, phoneVerifiedAt: new Date() },
      });
      return { user, counts };
    });
  }
}

/** Locks in id order, so two merges that touch the same users cannot deadlock. */
function lockUsers(
  tx: Prisma.TransactionClient,
  userIds: readonly string[],
): Promise<LockedUser[]> {
  return tx.$queryRaw<LockedUser[]>`
    SELECT id, account_type AS "accountType", status, phone,
           phone_verified_at IS NOT NULL AS "phoneVerified"
    FROM iam.users
    WHERE id IN (${Prisma.join(userIds.map((id) => Prisma.sql`${id}::uuid`))})
    ORDER BY id
    FOR UPDATE
  `;
}

/** Everything of `guestUserId` belongs to `accountUserId` afterwards. */
export async function moveGuestData(
  tx: Prisma.TransactionClient,
  guestUserId: string,
  accountUserId: string,
): Promise<GuestMergeCounts> {
  const guest = Prisma.sql`${guestUserId}::uuid`;
  const account = Prisma.sql`${accountUserId}::uuid`;

  const ringDesigns = await tx.$executeRaw`
    UPDATE design.ring_designs SET customer_id = ${account} WHERE customer_id = ${guest}`;
  const orders = await tx.$executeRaw`
    UPDATE ordering.orders SET customer_id = ${account} WHERE customer_id = ${guest}`;
  const engravingSources = await tx.$executeRaw`
    UPDATE personalization.engraving_sources SET customer_id = ${account} WHERE customer_id = ${guest}`;
  const payments = await tx.$executeRaw`
    UPDATE ordering.payments SET created_by_user_id = ${account} WHERE created_by_user_id = ${guest}`;
  const claims = await tx.$executeRaw`
    UPDATE after_sales.claims SET requester_user_id = ${account} WHERE requester_user_id = ${guest}`;
  // UNIQUE (user_id, event_key): the account already has this notification.
  const notificationsDropped = await tx.$executeRaw`
    DELETE FROM platform.notifications AS mine
    USING platform.notifications AS theirs
    WHERE mine.user_id = ${guest} AND theirs.user_id = ${account}
      AND theirs.event_key = mine.event_key`;
  const notifications = await tx.$executeRaw`
    UPDATE platform.notifications SET user_id = ${account} WHERE user_id = ${guest}`;
  // The table comes with the chatbot step; a database without it has nothing to move.
  const [chat] = await tx.$queryRaw<{ exists: boolean }[]>`
    SELECT to_regclass('platform.chat_messages') IS NOT NULL AS "exists"`;
  const chatMessages = chat?.exists
    ? await tx.$executeRaw`
        UPDATE platform.chat_messages SET user_id = ${account} WHERE user_id = ${guest}`
    : 0;
  const assets = await tx.$executeRaw`
    UPDATE platform.assets SET uploaded_by_user_id = ${account} WHERE uploaded_by_user_id = ${guest}`;
  const auditEvents = await tx.$executeRaw`
    UPDATE platform.audit_events SET actor_user_id = ${account} WHERE actor_user_id = ${guest}`;

  return {
    ringDesigns,
    orders,
    engravingSources,
    payments,
    claims,
    notifications,
    notificationsDropped,
    chatMessages,
    assets,
    auditEvents,
  };
}
