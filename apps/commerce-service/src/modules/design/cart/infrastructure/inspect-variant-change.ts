import type { GemstoneSelectionItem } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { validateGemstoneSlotSelections } from '../../../catalog/catalog-core/application/gemstone-selection.validation';
import type {
  VariantChangeGemstoneConflict,
  VariantChangeInspection,
} from '../application/cart.repository';

const SLOT_FIELD = /slotNumber=(\d+)/;

/**
 * DESIG-003 material change: the new variant must be ACTIVE (with its template and
 * material) and belong to the draft's ring template. Gemstone slots belong to the
 * template, so only per-variant compatibility can break; the result lists every
 * selection that no longer fits instead of failing on the first one.
 */
export async function inspectVariantChange(
  db: Prisma.TransactionClient,
  input: {
    currentVariantId: string;
    newVariantId: string;
    selections: readonly GemstoneSelectionItem[];
  },
): Promise<VariantChangeInspection> {
  const [current, next] = await Promise.all([
    db.template_variants.findUnique({
      where: { id: input.currentVariantId },
      select: { ring_template_id: true },
    }),
    db.template_variants.findFirst({
      where: {
        id: input.newVariantId,
        status: 'ACTIVE',
        ring_templates: { status: 'ACTIVE' },
        materials: { status: 'ACTIVE' },
      },
      select: {
        ring_template_id: true,
        standard_size: true,
        max_up_delta: true,
        max_down_delta: true,
        ring_templates: {
          select: {
            gemstone_groups: {
              select: {
                id: true,
                is_required: true,
                gemstone_slots: { select: { id: true, slot_index: true } },
              },
            },
          },
        },
      },
    }),
  ]);
  if (!next) return { kind: 'UNAVAILABLE' };
  if (!current || current.ring_template_id !== next.ring_template_id)
    return { kind: 'OTHER_TEMPLATE' };

  const optionIds = input.selections.map(({ gemstoneOptionId }) =>
    gemstoneOptionId.toLowerCase(),
  );
  const compatibilities = optionIds.length
    ? await db.template_compatibilities.findMany({
        where: {
          template_variant_id: input.newVariantId,
          gemstone_option_id: { in: optionIds },
          gemstone_options: { status: 'ACTIVE' },
        },
        select: { gemstone_option_id: true, gemstone_group_id: true },
      })
    : [];
  const slots = next.ring_templates.gemstone_groups.flatMap((group) =>
    group.gemstone_slots.map((slot) => ({
      id: slot.id,
      slotIndex: slot.slot_index,
      gemstoneGroupId: group.id,
      isRequired: group.is_required,
    })),
  );
  const { errors } = validateGemstoneSlotSelections(
    slots,
    compatibilities.map((option) => ({
      gemstoneOptionId: option.gemstone_option_id,
      gemstoneGroupId: option.gemstone_group_id,
    })),
    input.selections,
  );
  const gemstoneConflicts = errors.flatMap(
    (error): VariantChangeGemstoneConflict[] => {
      const slotNumber = Number(SLOT_FIELD.exec(error.field)?.[1]);
      if (!Number.isInteger(slotNumber)) return [];
      if (error.code === 'REQUIRED_SLOT_EMPTY')
        return [{ slotNumber, reason: 'REQUIRED' }];
      const selection = input.selections.find(
        (item) => item.slotNumber === slotNumber,
      );
      return [
        {
          slotNumber,
          ...(selection && {
            gemstoneOptionId: selection.gemstoneOptionId.toLowerCase(),
          }),
          reason: 'NOT_COMPATIBLE',
        },
      ];
    },
  );

  return {
    kind: 'OK',
    standardSize: Number(next.standard_size),
    maxUpDelta: Number(next.max_up_delta ?? 0),
    maxDownDelta: Number(next.max_down_delta ?? 0),
    gemstoneConflicts,
  };
}
