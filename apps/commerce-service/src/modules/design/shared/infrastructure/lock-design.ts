import type {
  Prisma,
  ring_designs,
} from '../../../../../generated/prisma/client';

/** The row of this customer, held until the transaction ends. */
export async function lockDesign(
  tx: Prisma.TransactionClient,
  customerId: string,
  designId: string,
): Promise<ring_designs | null> {
  await tx.$queryRaw`
    SELECT id FROM design.ring_designs
    WHERE id = ${designId}::uuid AND customer_id = ${customerId}::uuid
    FOR UPDATE`;
  return tx.ring_designs.findFirst({
    where: { id: designId, customer_id: customerId },
  });
}
