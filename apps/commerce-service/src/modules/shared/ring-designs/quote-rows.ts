import type { DesignStatus } from '@app/contracts';
import type { Prisma, ring_designs } from '../../../../generated/prisma/client';
import { toStoredConfig } from './design-config-json';
import type { QuotedRing } from './quoted-ring';

/** Writes down what every read already says (`quoteStatusAt`). The design must be locked. */
export async function expireQuotes(
  tx: Prisma.TransactionClient,
  designId: string,
  now: Date,
): Promise<void> {
  await tx.quotes.updateMany({
    where: {
      quote_requests: { ring_design_id: designId },
      status: { in: ['SENT', 'ACCEPTED'] },
      valid_until: { lt: now },
    },
    data: { status: 'EXPIRED' },
  });
}

/** A Custom ring leaves the cart: the customer may accept its quote again while it is in time. */
export async function releaseAcceptedQuote(
  tx: Prisma.TransactionClient,
  designId: string,
  now: Date,
): Promise<void> {
  await expireQuotes(tx, designId, now);
  await tx.quotes.updateMany({
    where: {
      quote_requests: { ring_design_id: designId },
      status: 'ACCEPTED',
    },
    data: { status: 'SENT', responded_at: null },
  });
}

/** The design is the ring of a quote again. Only its name stays. It must be locked. */
export function becomeQuotedRing(
  tx: Prisma.TransactionClient,
  design: ring_designs,
  ring: QuotedRing,
  status: DesignStatus,
  now: Date,
): Promise<ring_designs> {
  return tx.ring_designs.update({
    where: { id: design.id },
    data: {
      ring_variant_id: ring.ringVariantId ?? null,
      glb_asset_id: ring.glbAssetId ?? null,
      design_config: toStoredConfig(ring, design.design_config),
      status,
      updated_at: now,
    },
  });
}
