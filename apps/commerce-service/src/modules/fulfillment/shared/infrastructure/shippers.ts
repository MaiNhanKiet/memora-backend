import type { V3Client } from '../../../shared/v3-client';

/** By name. */
export async function readShippers(
  db: V3Client,
  ids: readonly string[],
): Promise<{ readonly id: string; readonly fullName: string }[]> {
  const users = await db.users.findMany({
    where: { id: { in: [...ids] } },
    select: { id: true, full_name: true },
    orderBy: [{ full_name: 'asc' }, { id: 'asc' }],
  });
  return users.map(({ id, full_name: fullName }) => ({ id, fullName }));
}
