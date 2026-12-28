import { Prisma, type ring_designs } from '../../../../generated/prisma/client';

/** The rows of an order, held until the transaction ends. Always by id, as every caller must. */
export async function lockDesigns(
  tx: Prisma.TransactionClient,
  customerId: string,
  designIds: readonly string[],
): Promise<ring_designs[]> {
  await tx.$queryRaw`
    SELECT id FROM design.ring_designs
    WHERE id = ANY(${[...designIds]}::uuid[]) AND customer_id = ${customerId}::uuid
    ORDER BY id
    FOR UPDATE`;
  return tx.ring_designs.findMany({
    where: { id: { in: [...designIds] }, customer_id: customerId },
  });
}

/**
 * The row, held until the transaction ends. Everything that changes a design, its requests or its
 * quotes locks this row first, so two changes never wait for each other.
 */
export async function lockDesign(
  tx: Prisma.TransactionClient,
  /** Undefined: staff, who may work on the design of any customer. */
  customerId: string | undefined,
  designId: string,
): Promise<ring_designs | null> {
  const isTheirs = customerId
    ? Prisma.sql`AND customer_id = ${customerId}::uuid`
    : Prisma.empty;
  await tx.$queryRaw`
    SELECT id FROM design.ring_designs
    WHERE id = ${designId}::uuid ${isTheirs}
    FOR UPDATE`;
  return tx.ring_designs.findFirst({
    where: { id: designId, customer_id: customerId },
  });
}
