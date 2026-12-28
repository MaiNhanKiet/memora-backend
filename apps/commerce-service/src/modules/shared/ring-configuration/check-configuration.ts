import { gemstoneMisfit } from './stone-rules';
import type {
  ConfigurationIssue,
  ConfigurationIssueCode,
  RingConfiguration,
  RingSelection,
} from './ring-configuration.types';

const MISFIT_ISSUES = {
  TYPE: ['GEMSTONE_TYPE_NOT_ALLOWED', 'loại đá này không dùng được cho'],
  SHAPE: ['GEMSTONE_SHAPE_NOT_ALLOWED', 'hình dạng đá này không hợp với'],
  SIZE: ['GEMSTONE_SIZE_NOT_ALLOWED', 'kích thước đá này không hợp với'],
} as const;

/**
 * Every reason a choice cannot be ordered as Preset; empty when it can. Pure: stock and prices are
 * not checked here. The number of stones is the number of slots of the variant, because the GLB
 * shows exactly those: another number of stones is another variant.
 */
export function checkConfiguration(
  selection: RingSelection,
  { variant, gemstones }: RingConfiguration,
): ConfigurationIssue[] {
  const issues: ConfigurationIssue[] = [];
  const add = (code: ConfigurationIssueCode, message: string, field: string) =>
    issues.push({ code, message, field });

  if (
    !variant?.isActive ||
    !variant.isTemplateActive ||
    !variant.isMaterialActive ||
    !variant.isRingSizeActive
  ) {
    add(
      'VARIANT_NOT_AVAILABLE',
      'Mẫu nhẫn này hiện không còn bán',
      'ringVariantId',
    );
    return issues;
  }
  if (variant.usage === 'CUSTOM') {
    add(
      'VARIANT_CUSTOM_ONLY',
      'Phôi trơn này chỉ dùng để đặt thiết kế riêng',
      'ringVariantId',
    );
    return issues;
  }

  const chosen = new Map<string, { quantity: number; diameters: number[] }>();
  selection.stones.forEach((stone, index) => {
    const { positionCode, gemstoneId, quantity } = stone;
    const field = `stones[${index}]`;
    const rule = Object.hasOwn(variant.stoneRules, positionCode)
      ? variant.stoneRules[positionCode]
      : undefined;
    if (rule === undefined) {
      add(
        'STONE_GROUP_UNKNOWN',
        `Mẫu nhẫn không có vị trí đá ${positionCode}`,
        `${field}.positionCode`,
      );
      return;
    }
    const group = chosen.get(positionCode) ?? { quantity: 0, diameters: [] };
    chosen.set(positionCode, group);
    group.quantity += quantity;

    const gemstone = gemstones.get(gemstoneId);
    if (!gemstone?.isActive) {
      add(
        'GEMSTONE_NOT_AVAILABLE',
        'Viên đá này hiện không còn bán',
        `${field}.gemstoneId`,
      );
      return;
    }
    const misfit = gemstoneMisfit(rule, gemstone);
    if (misfit !== null) {
      const [code, reason] = MISFIT_ISSUES[misfit];
      add(
        code,
        `${gemstone.name}: ${reason} vị trí ${positionCode}`,
        `${field}.gemstoneId`,
      );
      return;
    }
    if (gemstone.shape === 'ROUND') group.diameters.push(gemstone.lengthMm);
  });

  for (const group of Object.keys(variant.stoneRules)) {
    const slots = variant.stoneAnchors[group]?.length ?? 0;
    const quantity = chosen.get(group)?.quantity ?? 0;
    if (quantity !== slots) {
      add(
        'STONE_QUANTITY_INVALID',
        `Vị trí ${group} cần đúng ${slots} viên đá, đang chọn ${quantity}`,
        'stones',
      );
    }
  }

  for (const { groups, blocked_mm } of variant.blockedPairs) {
    const [first, second] = groups.map(
      (group) => chosen.get(group)?.diameters ?? [],
    );
    const blocked = blocked_mm.find(
      ([a, b]) => first.includes(a) && second.includes(b),
    );
    if (blocked) {
      add(
        'STONE_PAIR_BLOCKED',
        `Đá ${blocked[0]} mm ở ${groups[0]} và ${blocked[1]} mm ở ${groups[1]} quá sát nhau`,
        'stones',
      );
    }
  }

  const engraved = new Set<string>();
  selection.engravings?.forEach(({ zoneCode, engravingType }, index) => {
    const field = `engravings[${index}]`;
    const zone = variant.engravingZones.find(({ code }) => code === zoneCode);
    if (!zone) {
      add(
        'ENGRAVING_ZONE_UNKNOWN',
        `Mẫu nhẫn không có vùng khắc ${zoneCode}`,
        `${field}.zoneCode`,
      );
      return;
    }
    if (engraved.has(zoneCode)) {
      add(
        'ENGRAVING_ZONE_REPEATED',
        `Vùng ${zoneCode} chỉ khắc được một nội dung`,
        `${field}.zoneCode`,
      );
      return;
    }
    engraved.add(zoneCode);
    if (
      zone.types !== undefined &&
      !zone.types.some((type) => type === engravingType)
    ) {
      add(
        'ENGRAVING_TYPE_NOT_ALLOWED',
        `Vùng ${zoneCode} không hỗ trợ kiểu khắc này`,
        `${field}.engravingType`,
      );
    }
  });
  return issues;
}
