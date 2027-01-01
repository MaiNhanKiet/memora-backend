import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type { V3Client } from '../../../shared/v3-client';
import type { ClaimRings, RingToClaim } from '../application/claim-store.port';
import { toRing, WITH_ORDER } from './claim-rows';
import { claimsOfRings, listClaims } from './listed-claims';

@Injectable()
export class PrismaClaimRings implements ClaimRings {
  constructor(private readonly prisma: PrismaService) {}

  ofBuyer(buyerId: string): Promise<RingToClaim[]> {
    return readRings(this.prisma, {
      orders: { customer_id: buyerId, status: 'COMPLETED' },
    });
  }

  async bySerial(serialNo: string): Promise<RingToClaim | undefined> {
    const [ring] = await readRings(this.prisma, { serial_no: serialNo });
    if (ring) return ring;
    const former = await this.prisma.claims.findFirst({
      where: { serial_no: serialNo, new_serial_no: { not: null } },
      select: { ring_item_id: true },
    });
    if (!former) return undefined;
    return (await readRings(this.prisma, { id: former.ring_item_id }))[0];
  }

  async ownedBy(
    ringItemId: string,
    buyerId: string,
  ): Promise<RingToClaim | undefined> {
    return (
      await readRings(this.prisma, {
        id: ringItemId,
        orders: { customer_id: buyerId },
      })
    )[0];
  }
}

export async function readRings(
  client: V3Client,
  where: Prisma.ring_itemsWhereInput,
): Promise<RingToClaim[]> {
  const rows = await client.ring_items.findMany({
    where,
    include: WITH_ORDER,
    orderBy: [
      { orders: { completed_at: 'desc' } },
      { order_id: 'asc' },
      { item_no: 'asc' },
    ],
  });
  if (rows.length === 0) return [];
  // Prisma takes the partial unique index of the claims for "at most one": they are read by themselves.
  const claims = await listClaims(
    client,
    claimsOfRings(rows.map(({ id }) => id)),
  );
  return rows.map((row) => ({
    ring: toRing(row),
    claims: claims.filter(({ ringItemId }) => ringItemId === row.id),
  }));
}
