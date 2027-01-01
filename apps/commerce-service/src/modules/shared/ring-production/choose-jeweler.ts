import type { Prisma } from '../../../../generated/prisma/client';
import { OPEN_WORK } from './end-production';

export interface WorkshopStaff {
  readonly jewelerIds: readonly string[];
  readonly managerIds: readonly string[];
}

/**
 * The one with the fewest open work orders, then the one whose last work is the longest ago. Nobody checks
 * their own work, so the only Manager gets work only when nobody else is there. `preferredId` comes before
 * the others, however much they have to do.
 */
export async function chooseJeweler(
  tx: Prisma.TransactionClient,
  { jewelerIds, managerIds }: WorkshopStaff,
  preferredId: string | null = null,
): Promise<{ id: string; full_name: string } | undefined> {
  const onlyManager = managerIds.length === 1 ? managerIds[0] : null;
  const [chosen] = await tx.$queryRaw<{ id: string; full_name: string }[]>`
    SELECT u.id, u.full_name
    FROM iam.users u
    LEFT JOIN production.work_orders w ON w.jeweler_user_id = u.id
    WHERE u.id = ANY(${[...jewelerIds]}::uuid[])
    GROUP BY u.id, u.full_name
    ORDER BY u.id IS NOT DISTINCT FROM ${onlyManager}::uuid,
      u.id IS DISTINCT FROM ${preferredId}::uuid,
      count(w.id) FILTER (WHERE w.status = ANY(${[...OPEN_WORK]}::text[])),
      max(w.created_at) NULLS FIRST, u.id
    LIMIT 1`;
  return chosen;
}
