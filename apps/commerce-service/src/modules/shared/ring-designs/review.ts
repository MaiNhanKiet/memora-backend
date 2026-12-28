import type { ErrorReason } from '@app/common';
import {
  DESIGN_LIMITS,
  ENGRAVING_REASONS,
  type SourceType,
} from '@app/contracts';
import { hasSegment } from '../engraving-sources/canonical-recording';
import type { OwnEngravingSource } from '../engraving-sources/own-engraving-sources';
import {
  engravingFont,
  missingLetters,
  normalizeText,
} from '../engraving-text/engraving-fonts';
import {
  checkConfiguration,
  type ConfiguredGemstone,
  type ConfiguredVariant,
  type RingSelection,
} from '../ring-configuration';
import type {
  Engraving,
  SoundwaveEngraving,
  TextEngraving,
} from './design-config';

/** What is wrong with a ring. */
export class Review {
  /** What can never be right: such a design is not saved. */
  readonly refused: ErrorReason[] = [];
  /** What is missing or no longer sold: a draft is saved with it, but cannot be ordered. */
  readonly issues: ErrorReason[] = [];

  refuse(code: string, message: string, field: string): void {
    this.refused.push({ code, message, field });
  }

  warn(code: string, message: string, field: string): void {
    this.issues.push({ code, message, field });
  }

  /** Of a ring that is already saved, where both only mean "not orderable". */
  get all(): ErrorReason[] {
    return [...this.refused, ...this.issues];
  }
}

/** The part of the catalog a ring is checked against, inactive entries included. */
export interface RingCatalog {
  readonly variants: ReadonlyMap<string, ConfiguredVariant>;
  readonly gemstones: ReadonlyMap<string, ConfiguredGemstone>;
  /** Those of the owner of the ring. */
  readonly sources: ReadonlyMap<string, OwnEngravingSource>;
}

export interface PresetRing extends RingSelection {
  readonly engravings?: readonly Engraving[];
  readonly memoryEnabled?: boolean;
}

export function reviewPreset(ring: PresetRing, catalog: RingCatalog): Review {
  const review = new Review();
  const variant = catalog.variants.get(ring.ringVariantId);
  reviewIds(ring, catalog, review);
  if (variant || review.refused.length === 0) {
    const { gemstones } = catalog;
    review.issues.push(
      ...checkConfiguration(ring, { variant: variant ?? null, gemstones }),
    );
  }
  reviewEngravings(ring, variant, catalog.sources, review);
  return review;
}

/** Ids that were never in the catalog. */
export function reviewIds(
  ring: {
    readonly ringVariantId?: string;
    readonly stones: RingSelection['stones'];
  },
  { variants, gemstones }: Pick<RingCatalog, 'variants' | 'gemstones'>,
  review: Review,
): void {
  if (ring.ringVariantId !== undefined && !variants.has(ring.ringVariantId)) {
    review.refuse(
      'RING_VARIANT_UNKNOWN',
      'Không tìm thấy mẫu nhẫn này',
      'ringVariantId',
    );
  }
  ring.stones.forEach(({ gemstoneId }, index) => {
    if (gemstones.has(gemstoneId)) return;
    review.refuse(
      'GEMSTONE_UNKNOWN',
      'Không tìm thấy viên đá này',
      `stones[${index}].gemstoneId`,
    );
  });
}

/** The content of each engraving. Whether its zone exists is checked with the ring. */
export function reviewEngravings(
  {
    engravings = [],
    memoryEnabled = false,
  }: Pick<PresetRing, 'engravings' | 'memoryEnabled'>,
  variant: ConfiguredVariant | undefined,
  sources: RingCatalog['sources'],
  review: Review,
): void {
  engravings.forEach((engraving, index) => {
    const field = `engravings[${index}]`;
    if (engraving.engravingType === 'TEXT') {
      reviewText(engraving, variant, field, review);
    } else if (engraving.engravingType === 'SOUNDWAVE') {
      reviewSoundwave(engraving, sources, field, review);
    } else if (engraving.engravingSourceId !== undefined) {
      // Without one the store takes the fingerprint after the deposit.
      usableSource(
        engraving.engravingSourceId,
        { sourceType: 'FINGERPRINT', name: 'vân tay', other: 'vân tay khác' },
        sources,
        `${field}.engravingSourceId`,
        review,
      );
    }
  });
  const hasMemory = engravings.some(
    ({ engravingType }) => engravingType !== 'TEXT',
  );
  if (memoryEnabled && !hasMemory) {
    review.refuse(
      'MEMORY_NEEDS_ENGRAVING',
      'Kỷ niệm số cần nhẫn có khắc vân tay hoặc sóng âm',
      'memoryEnabled',
    );
  }
}

function reviewText(
  { text, zoneCode, font }: TextEngraving,
  variant: ConfiguredVariant | undefined,
  field: string,
  review: Review,
): void {
  if (text.trim() === '') {
    review.warn(
      'ENGRAVING_TEXT_MISSING',
      'Bạn chưa nhập nội dung khắc chữ',
      `${field}.text`,
    );
    return;
  }
  const zone = variant?.engravingZones.find(({ code }) => code === zoneCode);
  const max = zone?.max_chars ?? DESIGN_LIMITS.TEXT_LENGTH;
  // Characters as a person counts them, not UTF-16 units.
  if ([...normalizeText(text)].length > max) {
    review.refuse(
      'ENGRAVING_TEXT_TOO_LONG',
      `Vùng ${zoneCode} khắc được tối đa ${max} ký tự`,
      `${field}.text`,
    );
  }
  const drawnWith = engravingFont(font);
  if (!drawnWith) {
    review.warn(
      ENGRAVING_REASONS.FONT_UNKNOWN,
      'Phông chữ này không khắc được, hãy chọn phông khác',
      `${field}.font`,
    );
    return;
  }
  const missing = missingLetters(text, drawnWith);
  if (missing.length > 0) {
    review.warn(
      ENGRAVING_REASONS.TEXT_UNSUPPORTED,
      `Phông chữ này không khắc được ký tự: ${missing.join(' ')}`,
      `${field}.text`,
    );
  }
}

function reviewSoundwave(
  { engravingSourceId, segmentStartMs }: SoundwaveEngraving,
  sources: RingCatalog['sources'],
  field: string,
  review: Review,
): void {
  const path = `${field}.engravingSourceId`;
  if (engravingSourceId === undefined) {
    review.warn(
      'ENGRAVING_SOURCE_MISSING',
      'Bạn chưa chọn đoạn ghi âm để khắc',
      path,
    );
    return;
  }
  const source = usableSource(
    engravingSourceId,
    { sourceType: 'SOUNDWAVE', name: 'đoạn ghi âm', other: 'đoạn khác' },
    sources,
    path,
    review,
  );
  if (!source) return;
  if (!source.recording) {
    review.warn(
      'ENGRAVING_SOURCE_NOT_READY',
      'Đoạn ghi âm này chưa dùng để khắc được, hãy tải lên lại',
      path,
    );
  } else if (!hasSegment(source.recording.durationMs, segmentStartMs)) {
    review.warn(
      'ENGRAVING_SEGMENT_OUT_OF_RANGE',
      'Đoạn 3 giây bạn chọn dài quá đoạn ghi âm, hãy chọn lại',
      `${field}.segmentStartMs`,
    );
  }
}

interface SourceKind {
  readonly sourceType: SourceType;
  readonly name: string;
  readonly other: string;
}

/** Undefined, with the reason in `review`, when it cannot be engraved. */
function usableSource(
  sourceId: string,
  { sourceType, name, other }: SourceKind,
  sources: RingCatalog['sources'],
  path: string,
  review: Review,
): OwnEngravingSource | undefined {
  const source = sources.get(sourceId);
  if (source?.sourceType !== sourceType) {
    review.refuse(
      'ENGRAVING_SOURCE_UNKNOWN',
      `Không tìm thấy ${name} này`,
      path,
    );
    return undefined;
  }
  if (!source.isDeleted) return source;
  const label = name.charAt(0).toUpperCase() + name.slice(1);
  review.warn(
    'ENGRAVING_SOURCE_DELETED',
    `${label} này đã bị xóa, hãy chọn ${other}`,
    path,
  );
  return undefined;
}
