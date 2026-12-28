import type {
  ConfiguredGemstone,
  StoneGroupRule,
  StoneRules,
  StoneRulesOverride,
  VariantUsage,
} from './ring-configuration.types';

/** Field by field inside each group of the template (CAT-14). */
export function mergeStoneRules(
  rules: StoneRules,
  override: StoneRulesOverride | null | undefined,
): StoneRules {
  if (!override) return rules;
  return Object.fromEntries(
    Object.entries(rules).map(([group, rule]) => [
      group,
      { ...rule, ...override[group] },
    ]),
  );
}

export function variantUsage(
  rules: StoneRules,
  anchors: Readonly<Record<string, readonly string[]>> | undefined,
): VariantUsage {
  return Object.keys(rules).length > 0 && stoneCount(anchors) === 0
    ? 'CUSTOM'
    : 'PRESET';
}

export function stoneCount(
  anchors: Readonly<Record<string, readonly string[]>> | undefined,
): number {
  return Object.values(anchors ?? {}).reduce(
    (total, nodes) => total + nodes.length,
    0,
  );
}

export type GemstoneMisfit = 'TYPE' | 'SHAPE' | 'SIZE';

type GemstoneShape = Pick<
  ConfiguredGemstone,
  'gemstoneType' | 'shape' | 'lengthMm' | 'widthMm'
>;

/** Why a gemstone cannot go into a group, or `null` when it can. */
export function gemstoneMisfit(
  rule: StoneGroupRule,
  gemstone: GemstoneShape,
): GemstoneMisfit | null {
  if (!rule.allowed_stone_types.includes(gemstone.gemstoneType)) return 'TYPE';
  if (!rule.allowed_shapes.includes(gemstone.shape)) return 'SHAPE';
  const fits =
    gemstone.shape === 'ROUND'
      ? within(gemstone.lengthMm, rule.min_diameter_mm, rule.max_diameter_mm)
      : within(gemstone.lengthMm, rule.min_length_mm, rule.max_length_mm) &&
        within(gemstone.widthMm, rule.min_width_mm, rule.max_width_mm);
  return fits ? null : 'SIZE';
}

export function gemstoneFits(
  rule: StoneGroupRule,
  gemstone: GemstoneShape,
): boolean {
  return gemstoneMisfit(rule, gemstone) === null;
}

/** A limit that is missing never fits: the parser requires both for every allowed shape. */
function within(value: number, min?: number, max?: number): boolean {
  return min !== undefined && max !== undefined && value >= min && value <= max;
}
