import { isUUID } from 'class-validator';
import type { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { readSnapshot } from '../../../shared/orders/design-snapshot';
import { readStoredConfig } from '../../../shared/ring-designs/design-config-json';
import type { RingLook } from '../domain/stored-order';

interface RingToShow {
  readonly id: string;
  readonly design_snapshot: unknown;
}

interface BlankOfRing {
  readonly ring_item_id: string;
  readonly ring_variants: {
    readonly template_id: string;
    readonly material_id: string;
  } | null;
}

/** By ring. The snapshot has the names and the file; the rest of a 3D picture is in the design. */
export async function readRingLooks(
  prisma: PrismaService,
  rings: readonly RingToShow[],
  components: readonly BlankOfRing[],
): Promise<ReadonlyMap<string, RingLook>> {
  const designs = await prisma.ring_designs.findMany({
    where: {
      id: {
        in: rings
          .map((ring) => readSnapshot(ring.design_snapshot).designId)
          .filter((id) => isUUID(id)),
      },
    },
    select: { id: true, design_config: true },
  });
  const looks = rings.map((ring) => {
    const { designId, designType } = readSnapshot(ring.design_snapshot);
    const design = designs.find(({ id }) => id === designId);
    const config = design && readStoredConfig(design.design_config);
    const blank = components.find(
      (part) => part.ring_item_id === ring.id && part.ring_variants,
    )?.ring_variants;
    return {
      ringItemId: ring.id,
      // The blank a Jeweler took for a Custom ring is not what the customer designed.
      templateId: designType === 'PRESET' ? blank?.template_id : undefined,
      materialId: config?.materialId ?? blank?.material_id,
      glbScale: config?.glbScale,
      stones: config?.stones ?? [],
      engravings: config?.engravings ?? [],
    };
  });
  const materials = await prisma.materials.findMany({
    where: {
      id: { in: looks.flatMap(({ materialId }) => materialId ?? []) },
    },
    select: { id: true, render_color_hex: true },
  });
  return new Map(
    looks.map(({ ringItemId, ...look }) => [
      ringItemId,
      {
        ...look,
        materialColorHex: materials.find(({ id }) => id === look.materialId)
          ?.render_color_hex,
      },
    ]),
  );
}
