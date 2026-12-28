import { HttpStatus } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { ReasonedException } from '@app/common';
import {
  CART_LIMITS,
  CATALOG_CODE_PATTERN,
  CATALOG_LIMITS,
  DESIGN_LIMITS,
  DESIGN_REASONS,
  DESIGN_TYPES,
  ENGRAVING_FONT_PATTERN,
  FINGERPRINT_DEFAULT_SHAPE,
  FINGERPRINT_SHAPES,
  SOUNDWAVE_DEFAULT_WAVECODE_STYLE,
  SOUNDWAVE_WAVECODE_STYLES,
  type DesignEngraving as WireEngraving,
  type DesignFields,
  type DesignStone as WireStone,
  type EngravingPlacement as WireEngravingPlacement,
  type StonePlacement as WirePlacement,
} from '@app/contracts';
import {
  boolean,
  ENGRAVING_TYPES,
  invalid,
  isJsonObject,
  list,
  number,
  object,
  oneOf,
  text,
  tuple,
  type EngravingType,
  type JsonCheck,
  type JsonIssue,
} from '../../../shared/ring-configuration';
import type {
  DesignStone,
  Engraving,
  Placement,
  Vector,
} from '../../../shared/ring-designs/design-config';
import type {
  DesignContent,
  DesignEdit,
} from '../../shared/domain/ring-design';

/** No control character and no line break: it is engraved on one line. */
const ONE_LINE = /^[^\p{Cc}\p{Zl}\p{Zp}]*$/u;
const NAME = /^(?=.*\S)[^\p{Cc}\p{Zl}\p{Zp}]*$/u;
/** The longest `max_chars` a zone can have. */
const ANY_TEXT_LENGTH = 200;

const id: JsonCheck = (value, field, issues) => {
  if (!isUUID(value)) issues.push(invalid(field, 'phải là một id'));
};
/** '' is how a text is removed on the wire. */
const removableText =
  (check: JsonCheck): JsonCheck =>
  (value, field, issues) => {
    if (value !== '') check(value, field, issues);
  };
const removableId = removableText(id);
const code = text(CATALOG_CODE_PATTERN, CATALOG_LIMITS.CODE_LENGTH);
const measure = number({ above: 0, max: 1000, decimals: 3 });

const coordinate = number({
  min: -DESIGN_LIMITS.REACH_MM,
  max: DESIGN_LIMITS.REACH_MM,
});
const angle = number({ min: -360, max: 360 });
const PLACEMENT = {
  position: tuple(coordinate, coordinate, coordinate),
  rotation: tuple(angle, angle, angle),
};

const stoneList = list(
  object(
    {
      positionCode: code,
      gemstoneId: id,
      quantity: number({
        min: 1,
        max: CART_LIMITS.STONE_QUANTITY,
        decimals: 0,
      }),
    },
    {
      placements: list(object(PLACEMENT), { max: DESIGN_LIMITS.PLACEMENTS }),
    },
  ),
  { max: CART_LIMITS.STONES },
);

const ENGRAVING = { engravingType: oneOf(ENGRAVING_TYPES), zoneCode: code };
const engravingPlacement = object({
  ...PLACEMENT,
  widthMm: number({
    above: 0,
    max: DESIGN_LIMITS.ENGRAVING_WIDTH_MM,
    decimals: 3,
  }),
});
const ENGRAVING_CHECKS: Readonly<Record<EngravingType, JsonCheck>> = {
  TEXT: object(ENGRAVING, {
    placement: engravingPlacement,
    text: text(ONE_LINE, ANY_TEXT_LENGTH),
    font: text(ENGRAVING_FONT_PATTERN, 60),
    heightMm: number({
      above: 0,
      max: DESIGN_LIMITS.TEXT_HEIGHT_MM,
      decimals: 3,
    }),
  }),
  SOUNDWAVE: object(ENGRAVING, {
    placement: engravingPlacement,
    engravingSourceId: id,
    style: oneOf(SOUNDWAVE_WAVECODE_STYLES),
    segmentStartMs: number({
      min: 0,
      max: DESIGN_LIMITS.SEGMENT_START_MS,
      decimals: 0,
    }),
  }),
  FINGERPRINT: object(ENGRAVING, {
    placement: engravingPlacement,
    engravingSourceId: id,
    style: oneOf(FINGERPRINT_SHAPES),
  }),
};
/** Each type has its own fields. */
const engraving: JsonCheck = (value, field, issues) => {
  const type = isJsonObject(value)
    ? ENGRAVING_TYPES.find((item) => item === value.engravingType)
    : undefined;
  if (type) ENGRAVING_CHECKS[type](value, field, issues);
  else ENGRAVING.engravingType(undefined, `${field}.engravingType`, issues);
};
const engravingList = list(engraving, { max: DESIGN_LIMITS.ENGRAVINGS });

const FIELDS: Readonly<
  Record<Exclude<keyof DesignFields, 'stones' | 'engravings'>, JsonCheck>
> = {
  designType: oneOf(DESIGN_TYPES),
  name: removableText(text(NAME, DESIGN_LIMITS.NAME_LENGTH)),
  ringVariantId: removableId,
  materialId: removableId,
  ringSizeId: removableId,
  changes: object(
    {},
    { bandWidthMm: measure, bandThicknessMm: measure, faceWidthMm: measure },
  ),
  glbScale: number({ min: 0, max: DESIGN_LIMITS.GLB_SCALE }),
  memoryEnabled: boolean,
  quantity: number({ min: 1, max: CART_LIMITS.QUANTITY, decimals: 0 }),
};

/** 400 `DESIGN_DATA_INVALID` with every problem. Nothing here needs the catalog. */
export function readDesignFields(fields: DesignFields = {}): DesignEdit {
  const issues: JsonIssue[] = [];
  for (const [key, check] of Object.entries(FIELDS)) {
    const value = fields[key as keyof DesignFields];
    if (value !== undefined) check(value, key, issues);
  }
  const stones = fields.stones && (fields.stones.items ?? []);
  const engravings = fields.engravings && (fields.engravings.items ?? []);
  if (stones) checkStones(stones, issues);
  if (engravings) checkEngravings(engravings, issues);
  requireValid(issues);

  return {
    designType: fields.designType,
    name: removable(fields.name?.trim()),
    ringVariantId: removable(fields.ringVariantId?.toLowerCase()),
    materialId: removable(fields.materialId?.toLowerCase()),
    ringSizeId: removable(fields.ringSizeId?.toLowerCase()),
    changes: fields.changes,
    glbScale: removable(fields.glbScale),
    stones: stones?.map(toStone),
    engravings: engravings?.map(toEngraving),
    memoryEnabled: fields.memoryEnabled,
    quantity: fields.quantity,
  };
}

/** What is needed whatever the draft still misses. */
export function requireComplete(
  design: Omit<DesignContent, 'designType'> & Partial<DesignContent>,
): asserts design is DesignContent {
  const issues: JsonIssue[] = [];
  const require = (field: keyof DesignContent) => {
    if (design[field] !== undefined) return;
    const message = `${field}: còn thiếu`;
    issues.push({ code: 'FIELD_REQUIRED', message, field });
  };
  require('designType');
  if (design.designType === 'PRESET') require('ringVariantId');
  requireValid(issues);
}

function requireValid(issues: readonly JsonIssue[]): void {
  if (issues.length === 0) return;
  throw new ReasonedException(
    HttpStatus.BAD_REQUEST,
    DESIGN_REASONS.DATA_INVALID,
    issues,
  );
}

function checkStones(stones: readonly WireStone[], issues: JsonIssue[]): void {
  const before = issues.length;
  stoneList(stones, 'stones', issues);
  if (issues.length > before) return;
  let placed = 0;
  stones.forEach(({ quantity, placements = [] }, index) => {
    placed += placements.length;
    if (placements.length === 0 || placements.length === quantity) return;
    issues.push(
      invalid(
        `stones[${index}].placements`,
        `cần đúng ${quantity} vị trí, mỗi viên đá một vị trí`,
      ),
    );
  });
  if (placed > DESIGN_LIMITS.PLACEMENTS) {
    issues.push(
      invalid('stones', `đặt được tối đa ${DESIGN_LIMITS.PLACEMENTS} viên đá`),
    );
  }
}

function checkEngravings(
  engravings: readonly WireEngraving[],
  issues: JsonIssue[],
): void {
  engravingList(engravings, 'engravings', issues);
  const zones = new Set<string>();
  engravings.forEach(({ zoneCode }, index) => {
    if (zones.has(zoneCode)) {
      issues.push(
        invalid(
          `engravings[${index}].zoneCode`,
          'mỗi vùng chỉ khắc được một nội dung',
        ),
      );
    }
    zones.add(zoneCode);
  });
}

/** Empty and 0 are how a value is removed on the wire. */
function removable<T extends string | number>(
  value: T | undefined,
): T | null | undefined {
  return value === '' || value === 0 ? null : value;
}

function toStone(stone: WireStone): DesignStone {
  return {
    positionCode: stone.positionCode,
    gemstoneId: stone.gemstoneId.toLowerCase(),
    quantity: stone.quantity,
    placements: (stone.placements ?? []).map(toPlacement),
  };
}

function toEngraving(wire: WireEngraving): Engraving {
  const position = {
    zoneCode: wire.zoneCode,
    placement: wire.placement && toEngravingPlacement(wire.placement),
  };
  switch (wire.engravingType) {
    case 'TEXT':
      return {
        ...position,
        engravingType: 'TEXT',
        // One code point per letter, so letters with accents are counted once.
        text: (wire.text ?? '').normalize('NFC').trim(),
        font: wire.font,
        heightMm: wire.heightMm,
      };
    case 'SOUNDWAVE':
      return {
        ...position,
        engravingType: 'SOUNDWAVE',
        engravingSourceId: wire.engravingSourceId?.toLowerCase(),
        style:
          SOUNDWAVE_WAVECODE_STYLES.find((item) => item === wire.style) ??
          SOUNDWAVE_DEFAULT_WAVECODE_STYLE,
        segmentStartMs: wire.segmentStartMs ?? 0,
      };
    case 'FINGERPRINT':
      return {
        ...position,
        engravingType: 'FINGERPRINT',
        engravingSourceId: wire.engravingSourceId?.toLowerCase(),
        style:
          FINGERPRINT_SHAPES.find((item) => item === wire.style) ??
          FINGERPRINT_DEFAULT_SHAPE,
      };
  }
}

function toEngravingPlacement(wire: WireEngravingPlacement) {
  return { ...toPlacement(wire), widthMm: wire.widthMm };
}

/** Checked: both have 3 numbers. */
function toPlacement({ position, rotation }: WirePlacement): Placement {
  return {
    position: position as unknown as Vector,
    rotation: rotation as unknown as Vector,
  };
}
