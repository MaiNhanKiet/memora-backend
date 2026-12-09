import { Prisma } from '../../../../../generated/prisma/client';
import type {
  OrderingQuoteLineGemstoneRecord,
  OrderingQuoteRecord,
} from '../application/ordering.repository';
import type { QuoteWithItemsRow } from './prisma-ordering.mappers';

/**
 * Gemstone identity stored in `quote_items.metadata_json` of a GEMSTONE line.
 * One stone: `gemstoneSlotId` + `slotNumber`. One line covering several stones
 * through quantity: `slots` (ordered by slot number) instead.
 */
export interface QuoteLineGemstoneSlot {
  gemstoneSlotId: string;
  slotNumber: number;
}

export function gemstoneLineMetadata(input: {
  gemstoneOptionId: string;
  certifiedGemstoneId?: string;
  slots: readonly QuoteLineGemstoneSlot[];
}): Prisma.InputJsonObject {
  const slots = [...input.slots].sort((a, b) => a.slotNumber - b.slotNumber);
  return {
    gemstoneOptionId: input.gemstoneOptionId,
    ...(input.certifiedGemstoneId && {
      certifiedGemstoneId: input.certifiedGemstoneId,
    }),
    ...(slots.length === 1
      ? {
          gemstoneSlotId: slots[0].gemstoneSlotId,
          slotNumber: slots[0].slotNumber,
        }
      : slots.length > 1
        ? {
            slots: slots.map(({ gemstoneSlotId, slotNumber }) => ({
              gemstoneSlotId,
              slotNumber,
            })),
          }
        : {}),
  };
}

export interface VersionGemstoneFact {
  readonly slotNumber: number;
  readonly gemstoneOptionId: string;
  readonly optionName: string;
  readonly certifiedGemstoneId?: string;
  readonly certificateNumber?: string;
}

export interface QuoteLineGemstoneInput {
  readonly quantity: number;
  readonly metadata: Prisma.JsonValue | null;
  /** Option behind the line's price version (old lines without option metadata). */
  readonly priceOptionId?: string;
  readonly certified?: {
    readonly gemstoneOptionId: string;
    readonly certificateNumber?: string;
  };
  /** Stones of the ring item version the quote was built from, when known. */
  readonly versionGemstones?: readonly VersionGemstoneFact[];
  readonly optionNames: ReadonlyMap<string, string>;
}

function object(value: Prisma.JsonValue | null | undefined) {
  return value && !Array.isArray(value) && typeof value === 'object'
    ? value
    : undefined;
}

function metadataSlotNumbers(
  metadata: ReturnType<typeof object>,
): number[] | undefined {
  if (!metadata) return undefined;
  if (Array.isArray(metadata.slots)) {
    const numbers = metadata.slots.flatMap((slot) => {
      const value = object(slot)?.slotNumber;
      return typeof value === 'number' ? [value] : [];
    });
    return numbers.length ? numbers.sort((a, b) => a - b) : undefined;
  }
  return typeof metadata.slotNumber === 'number'
    ? [metadata.slotNumber]
    : undefined;
}

/**
 * Pure resolution of one GEMSTONE line. New lines carry option and slot in metadata. Older lines
 * are matched against the version's stones by certified id, or by option id; slots stay unset
 * when the match is ambiguous (the same option sits in more slots than the line quantity).
 */
export function resolveQuoteLineGemstone(
  input: QuoteLineGemstoneInput,
): OrderingQuoteLineGemstoneRecord | undefined {
  const metadata = object(input.metadata);
  const certifiedId =
    typeof metadata?.certifiedGemstoneId === 'string'
      ? metadata.certifiedGemstoneId
      : undefined;
  const optionId =
    (typeof metadata?.gemstoneOptionId === 'string'
      ? metadata.gemstoneOptionId
      : undefined) ??
    input.certified?.gemstoneOptionId ??
    input.priceOptionId;
  if (!optionId) return undefined;

  let slots = metadataSlotNumbers(metadata);
  let certificateNumber = input.certified?.certificateNumber;
  const stones = input.versionGemstones ?? [];
  if (!slots) {
    const matches = certifiedId
      ? stones.filter((stone) => stone.certifiedGemstoneId === certifiedId)
      : stones.filter(
          (stone) =>
            stone.gemstoneOptionId === optionId && !stone.certifiedGemstoneId,
        );
    if (matches.length > 0 && matches.length === input.quantity) {
      slots = matches.map((stone) => stone.slotNumber).sort((a, b) => a - b);
    }
  }
  if (certifiedId && certificateNumber === undefined) {
    certificateNumber = stones.find(
      (stone) => stone.certifiedGemstoneId === certifiedId,
    )?.certificateNumber;
  }
  const optionName =
    input.optionNames.get(optionId) ??
    stones.find((stone) => stone.gemstoneOptionId === optionId)?.optionName;
  if (!optionName) return undefined;
  return {
    slotNumber: slots?.length === 1 ? slots[0] : undefined,
    gemstoneOptionId: optionId,
    optionName,
    certifiedGemstoneId: certifiedId,
    certificateNumber,
    slotNumbers: slots && slots.length > 1 ? slots : [],
  };
}

type GemstoneLookupDb = Pick<
  Prisma.TransactionClient,
  | 'price_versions'
  | 'certified_gemstones'
  | 'gemstone_options'
  | 'ring_item_versions'
  | 'ring_item_version_gemstones'
>;

function versionIdFor(
  row: QuoteWithItemsRow,
  metadata: ReturnType<typeof object>,
  ringItemId: string,
  initialVersions: ReadonlyMap<string, string>,
) {
  const referenced = object(metadata?.finalQuoteRingItemVersions)?.[ringItemId];
  if (typeof referenced === 'string') return referenced;
  return row.quote_type === 'PROVISIONAL'
    ? initialVersions.get(ringItemId)
    : undefined;
}

/**
 * Fills `gemstone` on every GEMSTONE line of the given quotes. Constant number of queries for
 * the whole response (price versions, certified stones, version-1 ids, version stones, options).
 */
export async function attachQuoteLineGemstones(
  db: GemstoneLookupDb,
  rows: readonly QuoteWithItemsRow[],
  records: readonly OrderingQuoteRecord[],
): Promise<OrderingQuoteRecord[]> {
  const lines = rows.flatMap((row) =>
    row.quote_items
      .filter((item) => item.component_type === 'GEMSTONE')
      .map((item) => ({ row, item, metadata: object(item.metadata_json) })),
  );
  if (lines.length === 0) return [...records];

  const metaString = (
    metadata: ReturnType<typeof object>,
    key: string,
  ): string | undefined =>
    typeof metadata?.[key] === 'string' ? metadata[key] : undefined;
  const uniq = (values: (string | null | undefined)[]) => [
    ...new Set(values.filter((value): value is string => !!value)),
  ];

  const certifiedIds = uniq(
    lines.map(({ metadata }) => metaString(metadata, 'certifiedGemstoneId')),
  );
  const priceVersionIds = uniq(
    lines.flatMap(({ item, metadata }) =>
      metaString(metadata, 'gemstoneOptionId') ||
      metaString(metadata, 'certifiedGemstoneId')
        ? []
        : [item.price_version_id],
    ),
  );
  const provisionalRingItemIds = uniq(
    lines.flatMap(({ row, item, metadata }) =>
      row.quote_type === 'PROVISIONAL' &&
      !metadataSlotNumbers(metadata) &&
      item.ring_item_id
        ? [item.ring_item_id]
        : [],
    ),
  );
  const pricesQuery = priceVersionIds.length
    ? db.price_versions.findMany({
        where: { id: { in: priceVersionIds } },
        select: {
          id: true,
          price_items: { select: { gemstone_option_id: true } },
        },
      })
    : Promise.resolve([]);
  const certifiedQuery = certifiedIds.length
    ? db.certified_gemstones.findMany({
        where: { id: { in: certifiedIds } },
        select: {
          id: true,
          gemstone_option_id: true,
          certificate_number: true,
        },
      })
    : Promise.resolve([]);
  const initialQuery = provisionalRingItemIds.length
    ? db.ring_item_versions.findMany({
        where: { ring_item_id: { in: provisionalRingItemIds }, version_no: 1 },
        select: { id: true, ring_item_id: true },
      })
    : Promise.resolve([]);
  const prices = await pricesQuery;
  const certifiedRows: {
    id: string;
    gemstone_option_id: string;
    certificate_number: string | null;
  }[] = await certifiedQuery;
  const initialVersionRows = await initialQuery;
  const priceOption = new Map<string, string | null>();
  for (const price of prices)
    priceOption.set(price.id, price.price_items.gemstone_option_id);
  const certified = new Map<string, (typeof certifiedRows)[number]>();
  for (const row of certifiedRows) certified.set(row.id, row);
  const initialVersions = new Map<string, string>();
  for (const row of initialVersionRows)
    initialVersions.set(row.ring_item_id, row.id);

  const lineVersion = lines.map(({ row, item, metadata }) =>
    item.ring_item_id && !metadataSlotNumbers(metadata)
      ? versionIdFor(row, metadata, item.ring_item_id, initialVersions)
      : undefined,
  );
  const versionIds = uniq(lineVersion);
  const versionRows = versionIds.length
    ? await db.ring_item_version_gemstones.findMany({
        where: { ring_item_version_id: { in: versionIds } },
        select: {
          ring_item_version_id: true,
          gemstone_option_id: true,
          certified_gemstone_id: true,
          gemstone_slots: { select: { slot_index: true } },
          gemstone_options: { select: { name: true } },
          certified_gemstone: { select: { certificate_number: true } },
        },
      })
    : [];
  const stonesByVersion = new Map<string, VersionGemstoneFact[]>();
  for (const stone of versionRows) {
    const list = stonesByVersion.get(stone.ring_item_version_id) ?? [];
    list.push({
      slotNumber: stone.gemstone_slots.slot_index,
      gemstoneOptionId: stone.gemstone_option_id,
      optionName: stone.gemstone_options.name,
      certifiedGemstoneId: stone.certified_gemstone_id ?? undefined,
      certificateNumber:
        stone.certified_gemstone?.certificate_number ?? undefined,
    });
    stonesByVersion.set(stone.ring_item_version_id, list);
  }

  const optionIds = uniq([
    ...lines.map(({ metadata }) => metaString(metadata, 'gemstoneOptionId')),
    ...certifiedRows.map((row) => row.gemstone_option_id),
    ...[...priceOption.values()],
  ]);
  const optionRows = optionIds.length
    ? await db.gemstone_options.findMany({
        where: { id: { in: optionIds } },
        select: { id: true, name: true },
      })
    : [];
  const optionNames = new Map<string, string>();
  for (const row of optionRows) optionNames.set(row.id, row.name);

  const byItem = new Map<string, OrderingQuoteLineGemstoneRecord>();
  lines.forEach(({ item, metadata }, index) => {
    const certifiedId = metaString(metadata, 'certifiedGemstoneId');
    const certifiedRow = certifiedId ? certified.get(certifiedId) : undefined;
    const version = lineVersion[index];
    const gemstone = resolveQuoteLineGemstone({
      quantity: Number(item.quantity),
      metadata: item.metadata_json,
      priceOptionId:
        (item.price_version_id
          ? priceOption.get(item.price_version_id)
          : undefined) ?? undefined,
      certified: certifiedRow && {
        gemstoneOptionId: certifiedRow.gemstone_option_id,
        certificateNumber: certifiedRow.certificate_number ?? undefined,
      },
      versionGemstones: version ? stonesByVersion.get(version) : undefined,
      optionNames,
    });
    if (gemstone) byItem.set(item.id, gemstone);
  });
  return records.map((record) => ({
    ...record,
    items: record.items.map((item) => {
      const gemstone = byItem.get(item.id);
      return gemstone ? { ...item, gemstone } : item;
    }),
  }));
}
