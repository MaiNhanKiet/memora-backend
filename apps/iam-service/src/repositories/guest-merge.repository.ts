import { Prisma } from '../../generated/prisma/client';

/** Rows moved per table. */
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

/**
 * Everything of `guestUserId` belongs to `accountUserId` afterwards. For two guests who turn out to be
 * one person when they register (`UserRepository.upgradeGuest`).
 *
 * The single approved exception to schema ownership (docs/plans/active/iam-v3-auth.md section 3.4): IAM
 * moves the guest's rows in the other schemas of the database, because the move and the deletion of the
 * guest must be one transaction. Keep every cross-schema statement of IAM in this file. A new table that
 * points to a customer in `iam.users` needs a line here: until then its foreign key makes the merge fail
 * and roll back, it never loses data.
 */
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
