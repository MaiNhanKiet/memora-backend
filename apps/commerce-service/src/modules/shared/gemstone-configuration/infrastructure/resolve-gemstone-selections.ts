import { BadRequestException, ConflictException } from '@nestjs/common';
import type { GemstoneSelectionItem } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { validateGemstoneSlotSelections } from '../../../catalog/catalog-core/application/gemstone-selection.validation';
import { availableCertifiedGemstones } from '../../../inventory/inventory-core/infrastructure/prisma-certified-gemstone-allocations';
import { findActiveCertifiedGemstonePriceVersions } from '../../pricing/infrastructure/active-prices';
import type { ValidatedGemstoneSelection } from '../domain/validated-gemstone-selection';

export async function resolveGemstoneSelections(
  db: Prisma.TransactionClient,
  variantId: string,
  selections: readonly GemstoneSelectionItem[],
  at = new Date(),
): Promise<ValidatedGemstoneSelection[]> {
  const optionIds = selections.map(({ gemstoneOptionId }) =>
    gemstoneOptionId.toLowerCase(),
  );
  const certifiedIds = selections.flatMap(({ certifiedGemstoneId }) =>
    certifiedGemstoneId ? [certifiedGemstoneId.toLowerCase()] : [],
  );
  if (new Set(certifiedIds).size !== certifiedIds.length) {
    throw new BadRequestException(
      'A certified gemstone can only be selected once',
    );
  }
  const variant = await db.template_variants.findFirst({
    where: {
      id: variantId,
      status: 'ACTIVE',
      ring_templates: { status: 'ACTIVE' },
      materials: { status: 'ACTIVE' },
    },
    select: {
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
  });
  if (!variant)
    throw new BadRequestException(
      'The ring template or variant is no longer active',
    );

  const compatibilities = optionIds.length
    ? await db.template_compatibilities.findMany({
        where: {
          template_variant_id: variantId,
          gemstone_option_id: { in: optionIds },
          gemstone_options: { status: 'ACTIVE' },
        },
        select: {
          gemstone_option_id: true,
          gemstone_group_id: true,
          gemstone_options: { select: { certified_required: true } },
        },
      })
    : [];
  const slots = variant.ring_templates.gemstone_groups.flatMap((group) =>
    group.gemstone_slots.map((slot) => ({
      id: slot.id,
      slotIndex: slot.slot_index,
      gemstoneGroupId: group.id,
      isRequired: group.is_required,
    })),
  );
  const { slotIds, errors } = validateGemstoneSlotSelections(
    slots,
    compatibilities.map((option) => ({
      gemstoneOptionId: option.gemstone_option_id,
      gemstoneGroupId: option.gemstone_group_id,
    })),
    selections,
  );
  if (errors[0]) throw new BadRequestException(errors[0].message);

  const gems = certifiedIds.length
    ? await db.certified_gemstones.findMany({
        where: {
          id: { in: certifiedIds },
          ...availableCertifiedGemstones(at),
        },
        select: { id: true, gemstone_option_id: true },
      })
    : [];
  const prices = await findActiveCertifiedGemstonePriceVersions(
    db,
    certifiedIds,
    at,
  );

  return selections.map(({ gemstoneOptionId, certifiedGemstoneId }, index) => {
    const optionId = gemstoneOptionId.toLowerCase();
    const slotId = slotIds[index];
    const requiresCertificate = compatibilities.some(
      (option) =>
        option.gemstone_option_id === optionId &&
        option.gemstone_options.certified_required,
    );
    if (requiresCertificate !== Boolean(certifiedGemstoneId)) {
      throw new BadRequestException(
        'Select an exact inventory gemstone only for a certified option',
      );
    }
    if (!certifiedGemstoneId) return { slotId, optionId };
    const certifiedId = certifiedGemstoneId.toLowerCase();
    const gem = gems.find(({ id }) => id === certifiedId);
    if (!gem || gem.gemstone_option_id !== optionId) {
      throw new ConflictException(
        'Selected certified gemstone is unavailable or does not match the option',
      );
    }
    const price = prices.find(
      ({ price_items }) => price_items.certified_gemstone_id === certifiedId,
    );
    if (!price)
      throw new ConflictException(
        'Selected certified gemstone has no active price',
      );
    return {
      slotId,
      optionId,
      certifiedGemstoneId: certifiedId,
      priceVersionId: price.id,
      certifiedPrice: Number(price.amount),
    };
  });
}
