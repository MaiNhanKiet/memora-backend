import {
  boolean,
  invalid,
  list,
  number,
  object,
  oneOf,
  record,
  text,
  tuple,
  type JsonIssue,
} from './json-check';
import { mergeStoneRules, stoneCount } from './stone-rules';
import {
  ENGRAVING_TYPES,
  type GeometrySchema,
  type GeometrySpec,
  type StoneRules,
  type StoneRulesOverride,
} from './ring-configuration.types';

/** Zone and stone group codes, stone types and shapes. */
const CODE = /^[A-Z][A-Z0-9_-]{0,49}$/;
const MEASURE_NAME = /^[a-z][a-z0-9_]{0,49}$/;
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const code = text(CODE, 50);
const positiveMm = number({ above: 0, max: 1000, decimals: 3 });
const measureNames = list(text(MEASURE_NAME, 50), { max: 20, unique: true });

const STONE_LIMITS = [
  'min_diameter_mm',
  'max_diameter_mm',
  'min_length_mm',
  'max_length_mm',
  'min_width_mm',
  'max_width_mm',
] as const;

const STONE_REQUIRED = {
  allowed_stone_types: list(code, { min: 1, max: 50, unique: true }),
  allowed_shapes: list(code, { min: 1, max: 30, unique: true }),
  min_quantity: number({ min: 0, max: 500, decimals: 0 }),
  max_quantity: number({ min: 0, max: 500, decimals: 0 }),
};
const STONE_OPTIONAL = {
  ...Object.fromEntries(STONE_LIMITS.map((key) => [key, positiveMm])),
  default_stone_type: code,
};

const checkSchemaShape = object(
  {
    ring_type: oneOf(['CLOSED', 'OPEN']),
    zones: record(CODE, measureNames),
  },
  { parameters: measureNames },
);
const checkRulesShape = record(CODE, object(STONE_REQUIRED, STONE_OPTIONAL));
const checkOverrideShape = record(
  CODE,
  object({}, { ...STONE_REQUIRED, ...STONE_OPTIONAL }),
);

const size = tuple(positiveMm, positiveMm);
const checkSpecShape = object(
  {
    zones: record(
      CODE,
      record(MEASURE_NAME, number({ above: 0, max: 1000, decimals: 3 })),
    ),
  },
  {
    parameters: record(
      MEASURE_NAME,
      number({ min: 0, max: 1000, decimals: 3 }),
    ),
    limits: record(
      CODE,
      record(/^(min|max)_[a-z][a-z0-9_]{0,49}$/, positiveMm),
    ),
    stone_anchors: record(CODE, list(text(), { max: 500 })),
    slot_base_mm: record(CODE, positiveMm),
    blocked_pairs: list(
      object({
        groups: tuple(code, code),
        blocked_mm: list(size, { min: 1, max: 200 }),
      }),
      { max: 50 },
    ),
    engraving_zones: list(
      object(
        { code, node: text() },
        {
          types: list(oneOf(ENGRAVING_TYPES), { min: 1, max: 3, unique: true }),
          glb_asset_id: text(UUID, 36),
          ar_target: boolean,
          mm_per_uv: number({ above: 0 }),
          default: object(
            {},
            {
              center_uv: tuple(
                number({ min: 0, max: 1 }),
                number({ min: 0, max: 1 }),
              ),
              size_mm: size,
              rotation_deg: number({ min: -360, max: 360 }),
            },
          ),
          size_limits_mm: object({ min: positiveMm, max: positiveMm }),
          size_mm: size,
          max_chars: number({ min: 1, max: 200, decimals: 0 }),
          font: text(),
          text: text(/\S/, 200),
        },
      ),
      { max: 30 },
    ),
  },
);

export type JsonResult<T> =
  | { readonly value: T; readonly issues?: undefined }
  | { readonly value?: undefined; readonly issues: JsonIssue[] };

function result<T>(value: unknown, issues: JsonIssue[]): JsonResult<T> {
  return issues.length === 0 ? { value: value as T } : { issues };
}

export function parseGeometrySchema(
  value: unknown,
  field = 'geometrySchema',
): JsonResult<GeometrySchema> {
  const issues: JsonIssue[] = [];
  checkSchemaShape(value, field, issues);
  if (
    issues.length === 0 &&
    Object.keys((value as GeometrySchema).zones).length === 0
  ) {
    issues.push(invalid(`${field}.zones`, 'cần ít nhất một vùng'));
  }
  return result(value, issues);
}

export function parseStoneRules(
  value: unknown,
  knownStoneTypes: ReadonlySet<string>,
  field = 'stoneRules',
): JsonResult<StoneRules> {
  const issues: JsonIssue[] = [];
  checkRulesShape(value, field, issues);
  if (issues.length === 0) {
    checkStoneLimits(value as StoneRules, knownStoneTypes, field, issues);
  }
  return result(value, issues);
}

/** The override and the rules it gives once merged into those of the template (CAT-14). */
export function parseStoneRulesOverride(
  value: unknown,
  rules: StoneRules,
  knownStoneTypes: ReadonlySet<string>,
  field = 'stoneRulesOverride',
): JsonResult<{ override: StoneRulesOverride; merged: StoneRules }> {
  const issues: JsonIssue[] = [];
  checkOverrideShape(value, field, issues);
  if (issues.length > 0) return { issues };
  const override = value as StoneRulesOverride;
  for (const group of Object.keys(override)) {
    if (!Object.hasOwn(rules, group)) {
      issues.push(unknownGroup(`${field}.${group}`, group));
    }
  }
  const merged = mergeStoneRules(rules, override);
  checkStoneLimits(merged, knownStoneTypes, field, issues);
  return result({ override, merged }, issues);
}

function checkStoneLimits(
  rules: StoneRules,
  knownStoneTypes: ReadonlySet<string>,
  field: string,
  issues: JsonIssue[],
): void {
  for (const [group, rule] of Object.entries(rules)) {
    const path = `${field}.${group}`;
    for (const type of rule.allowed_stone_types) {
      if (knownStoneTypes.has(type)) continue;
      issues.push({
        code: 'GEMSTONE_TYPE_UNKNOWN',
        message: `${path}: chưa có loại đá ${type}`,
        field: `${path}.allowed_stone_types`,
      });
    }
    if (
      rule.default_stone_type !== undefined &&
      !rule.allowed_stone_types.includes(rule.default_stone_type)
    ) {
      issues.push(
        invalid(
          `${path}.default_stone_type`,
          'phải nằm trong allowed_stone_types',
        ),
      );
    }
    if (rule.min_quantity > rule.max_quantity) {
      issues.push(
        invalid(`${path}.min_quantity`, 'không được lớn hơn max_quantity'),
      );
    }
    const required = new Set([
      ...(rule.allowed_shapes.includes('ROUND') ? (['diameter'] as const) : []),
      ...(rule.allowed_shapes.some((shape) => shape !== 'ROUND')
        ? (['length', 'width'] as const)
        : []),
    ]);
    for (const measure of ['diameter', 'length', 'width'] as const) {
      const limits = [
        [`min_${measure}_mm`, rule[`min_${measure}_mm`]],
        [`max_${measure}_mm`, rule[`max_${measure}_mm`]],
      ] as const;
      const [min, max] = limits.map(([, limit]) => limit);
      if (min !== undefined && max !== undefined) {
        if (min > max) {
          issues.push(
            invalid(
              `${path}.min_${measure}_mm`,
              `không được lớn hơn max_${measure}_mm`,
            ),
          );
        }
      } else if (required.has(measure) || min !== max) {
        for (const [key, limit] of limits) {
          if (limit !== undefined) continue;
          issues.push({
            code: 'FIELD_REQUIRED',
            message: `${path}.${key}: còn thiếu`,
            field: `${path}.${key}`,
          });
        }
      }
    }
  }
}

/**
 * The geometry of one blank against the schema and the merged stone rules of its template. The
 * nodes themselves are checked against the GLB separately.
 */
export function parseGeometrySpec(
  value: unknown,
  schema: GeometrySchema,
  stoneRules: StoneRules,
  field = 'geometrySpec',
): JsonResult<GeometrySpec> {
  const issues: JsonIssue[] = [];
  checkSpecShape(value, field, issues);
  if (issues.length > 0) return { issues };
  const spec = value as GeometrySpec;
  checkZones(spec, schema, field, issues);
  checkStones(spec, stoneRules, field, issues);
  checkEngravingZones(spec, field, issues);
  checkNodesUsedOnce(spec, field, issues);
  return result(spec, issues);
}

function checkZones(
  spec: GeometrySpec,
  schema: GeometrySchema,
  field: string,
  issues: JsonIssue[],
): void {
  const zonesShape = object(
    Object.fromEntries(
      Object.entries(schema.zones).map(([zone, names]) => [
        zone,
        object(Object.fromEntries(names.map((name) => [name, accept])), {
          weight_g: accept,
        }),
      ]),
    ),
  );
  zonesShape(spec.zones, `${field}.zones`, issues);
  const parametersShape = object(
    Object.fromEntries((schema.parameters ?? []).map((name) => [name, accept])),
  );
  parametersShape(spec.parameters ?? {}, `${field}.parameters`, issues);

  for (const [zone, limits] of Object.entries(spec.limits ?? {})) {
    const values = Object.hasOwn(spec.zones, zone) ? spec.zones[zone] : {};
    for (const [key, limit] of Object.entries(limits)) {
      const path = `${field}.limits.${zone}.${key}`;
      const name = key.slice('min_'.length);
      if (!Object.hasOwn(values, name)) {
        issues.push({
          code: 'FIELD_UNKNOWN',
          message: `${path}: vùng ${zone} không có ${name}`,
          field: path,
        });
      } else if (
        key.startsWith('min_') ? limit > values[name] : limit < values[name]
      ) {
        issues.push(
          invalid(path, `kích thước gốc ${values[name]} nằm ngoài giới hạn`),
        );
      }
    }
  }
}

function checkStones(
  spec: GeometrySpec,
  stoneRules: StoneRules,
  field: string,
  issues: JsonIssue[],
): void {
  const anchors = spec.stone_anchors ?? {};
  const knownGroup = (group: string, path: string) => {
    if (!Object.hasOwn(stoneRules, group))
      issues.push(unknownGroup(path, group));
  };
  for (const key of ['stone_anchors', 'slot_base_mm'] as const) {
    for (const group of Object.keys(spec[key] ?? {})) {
      knownGroup(group, `${field}.${key}.${group}`);
    }
  }
  spec.blocked_pairs?.forEach(({ groups }, index) => {
    const path = `${field}.blocked_pairs[${index}].groups`;
    if (groups[0] === groups[1]) {
      issues.push(invalid(path, 'cần hai nhóm khác nhau'));
    }
    groups.forEach((group, position) =>
      knownGroup(group, `${path}[${position}]`),
    );
  });

  // A plain blank of a ring with stones has no slot at all: it is only for Custom.
  if (stoneCount(anchors) === 0) return;
  for (const [group, rule] of Object.entries(stoneRules)) {
    const slots = Object.hasOwn(anchors, group) ? anchors[group].length : 0;
    if (slots < rule.min_quantity || slots > rule.max_quantity) {
      const path = `${field}.stone_anchors.${group}`;
      issues.push({
        code: 'STONE_COUNT_OUT_OF_RANGE',
        message: `${path}: có ${slots} ổ đá, quy tắc cho phép ${rule.min_quantity} đến ${rule.max_quantity}`,
        field: path,
      });
    }
  }
}

function checkEngravingZones(
  spec: GeometrySpec,
  field: string,
  issues: JsonIssue[],
): void {
  const codes = new Set<string>();
  spec.engraving_zones?.forEach((zone, index) => {
    const path = `${field}.engraving_zones[${index}]`;
    if (codes.has(zone.code)) {
      issues.push(invalid(`${path}.code`, `mã ${zone.code} bị lặp`));
    }
    codes.add(zone.code);
    const limits = zone.size_limits_mm;
    if (limits && limits.min > limits.max) {
      issues.push(
        invalid(`${path}.size_limits_mm.min`, 'không được lớn hơn max'),
      );
    }
  });
}

function checkNodesUsedOnce(
  spec: GeometrySpec,
  field: string,
  issues: JsonIssue[],
): void {
  const used = new Set<string>();
  for (const { node, file, path } of specNodes(spec, field)) {
    const key = `${file ?? ''}/${node}`;
    if (used.has(key)) {
      issues.push({
        code: 'NODE_REPEATED',
        message: `${path}: node ${node} đã được dùng ở chỗ khác`,
        field: path,
      });
    }
    used.add(key);
  }
}

export interface SpecNode {
  readonly node: string;
  /** Asset id of the GLB that holds the node; undefined: the GLB of the ring. */
  readonly file?: string;
  readonly path: string;
}

/** Every GLB node a geometry points to. */
export function specNodes(spec: GeometrySpec, field: string): SpecNode[] {
  return [
    ...Object.entries(spec.stone_anchors ?? {}).flatMap(([group, nodes]) =>
      nodes.map((node, index) => ({
        node,
        path: `${field}.stone_anchors.${group}[${index}]`,
      })),
    ),
    ...(spec.engraving_zones ?? []).map(({ node, glb_asset_id }, index) => ({
      node,
      file: glb_asset_id?.toLowerCase(),
      path: `${field}.engraving_zones[${index}].node`,
    })),
  ];
}

function unknownGroup(field: string, group: string): JsonIssue {
  return {
    code: 'STONE_GROUP_UNKNOWN',
    message: `${field}: mẫu nhẫn không có nhóm đá ${group}`,
    field,
  };
}

/** The value was already checked; only the key matters. */
function accept(): void {}
