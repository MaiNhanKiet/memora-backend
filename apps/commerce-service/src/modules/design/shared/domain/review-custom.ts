import type { ConfiguredVariant } from '../../../shared/ring-configuration';
import type { Measure } from '../../../shared/ring-designs/design-config';
import {
  Review,
  reviewEngravings,
  reviewIds,
  type RingCatalog,
} from '../../../shared/ring-designs/review';
import type { DesignContent } from './ring-design';
import { overlappingStones } from './overlapping-stones';

export interface CatalogChoice {
  /** The name of a material, the code of a size. */
  readonly label: string;
  readonly isActive: boolean;
}

/** Everything a design is checked against and shown with. */
export interface StudioCatalog extends RingCatalog {
  /** By id, as chosen in a design. */
  readonly materials: ReadonlyMap<string, CatalogChoice>;
  readonly ringSizes: ReadonlyMap<string, CatalogChoice>;
}

type CustomDesign = DesignContent & { readonly glbAssetId?: string };

const LIMITS: Readonly<Record<Measure, readonly [zone: string, name: string]>> =
  {
    bandWidthMm: ['BAND', 'width_mm'],
    bandThicknessMm: ['BAND', 'thickness_mm'],
    faceWidthMm: ['FACE', 'width_mm'],
  };

/** Whether a Custom ring can really be made is decided by the Jeweler, not here. */
export function reviewCustom(
  design: CustomDesign,
  catalog: StudioCatalog,
): Review {
  const review = new Review();
  const blank =
    design.ringVariantId === undefined
      ? undefined
      : catalog.variants.get(design.ringVariantId);
  reviewIds(design, catalog, review);
  reviewBlank(design, blank, review);
  reviewChoice(design.materialId, catalog.materials, MATERIAL, review, blank);
  reviewChoice(design.ringSizeId, catalog.ringSizes, RING_SIZE, review, blank);
  reviewMeasures(design, blank, review);
  reviewStones(design, blank, catalog, review);
  reviewEngravings(design, blank, catalog.sources, review);
  reviewZones(design, blank, review);
  return review;
}

function reviewBlank(
  design: CustomDesign,
  blank: ConfiguredVariant | undefined,
  review: Review,
): void {
  if (blank) {
    if (blank.isActive && blank.isTemplateActive) return;
    review.warn(
      'VARIANT_NOT_AVAILABLE',
      'Phôi này hiện không còn dùng để thiết kế',
      'ringVariantId',
    );
  } else if (
    design.ringVariantId === undefined &&
    design.glbAssetId === undefined
  ) {
    review.warn('BLANK_MISSING', 'Bạn chưa có phôi nhẫn', 'ringVariantId');
  }
}

interface ChoiceKind {
  readonly field: 'materialId' | 'ringSizeId';
  readonly code: 'MATERIAL' | 'RING_SIZE';
  readonly name: string;
  readonly isActive: (blank: ConfiguredVariant) => boolean;
}

const MATERIAL: ChoiceKind = {
  field: 'materialId',
  code: 'MATERIAL',
  name: 'vật liệu',
  isActive: ({ isMaterialActive }) => isMaterialActive,
};
const RING_SIZE: ChoiceKind = {
  field: 'ringSizeId',
  code: 'RING_SIZE',
  name: 'size nhẫn',
  isActive: ({ isRingSizeActive }) => isRingSizeActive,
};

/** The material or the size: the chosen one, else the one of the blank. */
function reviewChoice(
  id: string | undefined,
  choices: ReadonlyMap<string, CatalogChoice>,
  { field, code, name, isActive }: ChoiceKind,
  review: Review,
  blank: ConfiguredVariant | undefined,
): void {
  if (id !== undefined && !choices.has(id)) {
    review.refuse(`${code}_UNKNOWN`, `Không tìm thấy ${name} này`, field);
    return;
  }
  const isUsable =
    id === undefined ? blank && isActive(blank) : choices.get(id)?.isActive;
  if (isUsable) return;
  if (isUsable === undefined) {
    review.warn(`${code}_MISSING`, `Bạn chưa chọn ${name}`, field);
  } else {
    review.warn(
      `${code}_NOT_AVAILABLE`,
      `Hiện không còn dùng ${name} này`,
      field,
    );
  }
}

function reviewMeasures(
  { changes, glbScale, glbAssetId, ringVariantId }: CustomDesign,
  blank: ConfiguredVariant | undefined,
  review: Review,
): void {
  for (const [measure, value] of Object.entries(changes)) {
    if (value === undefined) continue;
    const [zone, name] = LIMITS[measure as Measure];
    const limits = blank?.limits[zone];
    const min = limits?.[`min_${name}`];
    const max = limits?.[`max_${name}`];
    const field = `changes.${measure}`;
    if (min === undefined || max === undefined) {
      review.refuse(
        'MEASURE_NOT_ADJUSTABLE',
        'Phôi này không đổi được kích thước này',
        field,
      );
    } else if (value < min || value > max) {
      review.refuse(
        'MEASURE_OUT_OF_RANGE',
        `Kích thước này phải từ ${min} đến ${max} mm`,
        field,
      );
    }
  }
  const usesAiBlank = glbAssetId !== undefined && ringVariantId === undefined;
  if (glbScale !== undefined && !usesAiBlank) {
    review.refuse(
      'GLB_SCALE_NEEDS_AI_BLANK',
      'Chỉ phôi tạo bằng AI mới có tỷ lệ',
      'glbScale',
    );
  }
}

function reviewStones(
  { stones }: CustomDesign,
  blank: ConfiguredVariant | undefined,
  { gemstones }: StudioCatalog,
  review: Review,
): void {
  // Stones without a place of their own go into the slots of the blank.
  const slotsUsed = new Map<string, number>();
  stones.forEach(
    ({ positionCode, gemstoneId, quantity, placements }, index) => {
      if (gemstones.get(gemstoneId)?.isActive === false) {
        review.warn(
          'GEMSTONE_NOT_AVAILABLE',
          'Viên đá này hiện không còn bán',
          `stones[${index}].gemstoneId`,
        );
      }
      if (placements.length > 0) return;
      const used = (slotsUsed.get(positionCode) ?? 0) + quantity;
      slotsUsed.set(positionCode, used);
      const slots = slotsOf(blank, positionCode);
      if (used <= slots) return;
      review.warn(
        'STONE_PLACEMENT_MISSING',
        `Bạn chưa đặt vị trí cho đá ở nhóm ${positionCode}`,
        `stones[${index}].placements`,
      );
    },
  );
  for (const index of overlappingStones(stones, gemstones)) {
    review.warn(
      'STONES_OVERLAP',
      'Có viên đá đặt chồng lên viên khác',
      `stones[${index}].placements`,
    );
  }
}

function slotsOf(blank: ConfiguredVariant | undefined, group: string): number {
  return blank && Object.hasOwn(blank.stoneAnchors, group)
    ? blank.stoneAnchors[group].length
    : 0;
}

function reviewZones(
  { engravings }: CustomDesign,
  blank: ConfiguredVariant | undefined,
  review: Review,
): void {
  engravings.forEach(({ engravingType, zoneCode, placement }, index) => {
    if (placement) return;
    const zone = blank?.engravingZones.find(({ code }) => code === zoneCode);
    if (zone && (zone.types?.includes(engravingType) ?? true)) return;
    review.warn(
      'ENGRAVING_PLACEMENT_MISSING',
      `Bạn chưa đặt vị trí cho hình khắc ở vùng ${zoneCode}`,
      `engravings[${index}].placement`,
    );
  });
}
