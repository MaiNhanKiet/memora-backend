import type { CareServiceType } from '@app/contracts';
import { addDays } from '../../../shared/deliveries/delivery-days';
import { PriceBook } from '../../../shared/price-book/price-book';
import { readStoredLines } from '../../../shared/ring-designs/price-lines-json';
import type { V3Client } from '../../../shared/v3-client';
import { vietnamDate } from '../../../shared/vietnam-day';
import type { OfferedStone, RepairOffers } from '../domain/repair-offers';
import type { StoredRing } from '../domain/stored-claim';
import { missingStones } from './repair-stones';

/** One query after the other: `client` can be a transaction, which has one connection. */
export async function readOffers(
  client: V3Client,
  ring: StoredRing,
  {
    now,
    serviceWarrantyDays,
  }: { readonly now: Date; readonly serviceWarrantyDays: number },
): Promise<RepairOffers> {
  const services = await client.services.findMany({
    orderBy: [{ service_type: 'asc' }, { name: 'asc' }],
  });
  const lastDone = await readLastDone(client, ring.id);
  const madeAgainAt = await readMadeAgain(client, ring.id);
  const metal = await readMetal(client, ring);
  const stones = await client.ring_item_components.findMany({
    where: { ring_item_id: ring.id, component_type: 'GEMSTONE' },
    include: {
      gemstones: { select: { name: true } },
      stock_allocations: {
        where: { status: { in: ['ISSUED', 'SCRAPPED'] } },
        select: { status: true, quantity: true },
      },
    },
    orderBy: { position_code: 'asc' },
  });
  const prices = await PriceBook.load(client, {
    at: now,
    materialIds: metal ? [metal.id] : [],
    gemstoneIds: stones.flatMap(({ gemstone_id }) => gemstone_id ?? []),
  });
  return {
    warrantyUntil:
      ring.warrantyExpiresAt && vietnamDate(ring.warrantyExpiresAt),
    services: services.map((row) => {
      const doneAt = latest(
        lastDone.get(row.id),
        // A ring that was made again: every repair of it is free for these days.
        row.service_type === 'WARRANTY' ? madeAgainAt : undefined,
      );
      return {
        id: row.id,
        code: row.code,
        name: row.name,
        type: row.service_type as CareServiceType,
        priceVnd: row.price_vnd ?? undefined,
        durationDays: row.duration_days,
        isActive: row.is_active,
        redoneFreeUntil:
          doneAt && addDays(vietnamDate(doneAt), serviceWarrantyDays),
      };
    }),
    metal: metal && {
      name: metal.name,
      pricePerGramVnd: prices.materialPerGram(metal.id)?.amountVnd,
    },
    stones: stones.map((row): OfferedStone => ({
      componentId: row.id,
      name: row.gemstones?.name ?? '',
      positionCode: row.position_code ?? '',
      quantity: row.quantity,
      missing: missingStones(row),
      priceVnd: row.gemstone_id
        ? prices.gemstone(row.gemstone_id)?.amountVnd
        : undefined,
    })),
  };
}

/** When a ring came back with each service done to it. A free maintenance is no work (AFT-11). */
async function readLastDone(
  client: V3Client,
  ringItemId: string,
): Promise<Map<string, Date>> {
  const rows = await client.claim_services.findMany({
    where: {
      coverage_type: { not: 'FREE_MAINTENANCE' },
      claims: {
        ring_item_id: ringItemId,
        status: 'CLOSED',
        resolution: 'REPAIR',
      },
    },
    select: { service_id: true, claims: { select: { closed_at: true } } },
    orderBy: { claims: { closed_at: 'asc' } },
  });
  return new Map(
    rows.flatMap(({ service_id, claims }) =>
      claims.closed_at ? [[service_id, claims.closed_at] as const] : [],
    ),
  );
}

/** When the ring came back that was made again for its last exchange. */
async function readMadeAgain(
  client: V3Client,
  ringItemId: string,
): Promise<Date | undefined> {
  const { _max } = await client.claims.aggregate({
    where: {
      ring_item_id: ringItemId,
      status: 'CLOSED',
      resolution: 'EXCHANGE',
    },
    _max: { closed_at: true },
  });
  return _max.closed_at ?? undefined;
}

function latest(...dates: readonly (Date | undefined)[]): Date | undefined {
  return dates
    .filter((date) => date !== undefined)
    .toSorted((a, b) => a.getTime() - b.getTime())
    .at(-1);
}

/**
 * The metal of a ring. A blank from the catalog names it. A custom blank does not: the price the ring was
 * sold with does, and an old ring without that keeps the name.
 */
async function readMetal(
  client: V3Client,
  ring: StoredRing,
): Promise<{ id: string; name: string } | undefined> {
  const blank = await client.ring_item_components.findFirst({
    where: { ring_item_id: ring.id, component_type: 'PRESET_BLANK' },
    select: {
      ring_variants: {
        select: { materials: { select: { id: true, name: true } } },
      },
    },
  });
  if (blank?.ring_variants) return blank.ring_variants.materials;
  const { price_snapshot } = await client.ring_items.findUniqueOrThrow({
    where: { id: ring.id },
    select: { price_snapshot: true },
  });
  const line = readStoredLines(
    (price_snapshot as { lines?: unknown }).lines,
  ).find(({ kind }) => kind === 'MATERIAL');
  if (line?.priceVersionId) {
    const version = await client.price_versions.findUnique({
      where: { id: line.priceVersionId },
      select: {
        price_items: {
          select: { materials: { select: { id: true, name: true } } },
        },
      },
    });
    if (version?.price_items.materials) return version.price_items.materials;
  }
  const named = await client.materials.findMany({
    where: { name: ring.design.materialName },
    select: { id: true, name: true },
    take: 2,
  });
  // Two with one name: nobody guesses a price.
  return named.length === 1 ? named[0] : undefined;
}
