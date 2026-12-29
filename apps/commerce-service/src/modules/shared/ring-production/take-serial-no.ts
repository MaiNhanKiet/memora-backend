import type { Prisma } from '../../../../generated/prisma/client';
import { readableCode } from '../readable-code';

/**
 * A number no ring has, had or is about to get. It can be of a ring or of a claim whose ring was made again,
 * so no unique index covers both: one number at a time is taken, until the transaction ends. It is the last
 * lock, after the order, the claim and the stock.
 */
export async function takeSerialNo(
  tx: Prisma.TransactionClient,
  newNumber = () => readableCode('MR-'),
): Promise<string> {
  await tx.$executeRaw`
    SELECT pg_advisory_xact_lock(hashtextextended('ring-serial-no', 0))`;
  for (;;) {
    const serialNo = newNumber();
    const known =
      (await tx.ring_items.count({ where: { serial_no: serialNo } })) +
      (await tx.claims.count({
        where: { OR: [{ serial_no: serialNo }, { new_serial_no: serialNo }] },
      }));
    if (known === 0) return serialNo;
  }
}
