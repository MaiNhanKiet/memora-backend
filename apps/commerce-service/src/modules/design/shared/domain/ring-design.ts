import type { ErrorReason } from '@app/common';
import type { DesignStatus, DesignType } from '@app/contracts';
import {
  MEASURES,
  type DesignConfig,
} from '../../../shared/ring-designs/design-config';

/** What a customer decides about one ring. */
export interface DesignContent extends DesignConfig {
  readonly designType: DesignType;
  readonly name?: string;
  /** PRESET: the ring itself. CUSTOM: the blank it starts from. */
  readonly ringVariantId?: string;
  readonly quantity: number;
}

export interface RingDesign extends DesignContent {
  readonly id: string;
  readonly status: DesignStatus;
  /** The blank made by AI. Written by the AI blanks only. */
  readonly glbAssetId?: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** The ring itself, whatever becomes of the design. */
export type DesignedRing = Omit<
  RingDesign,
  'id' | 'designType' | 'status' | 'quantity' | 'createdAt' | 'updatedAt'
>;

/** An absent field stays, `null` removes it. */
export type DesignEdit = {
  readonly [K in keyof DesignContent]?: Removable<DesignContent, K>;
};
type Removable<T, K extends keyof T> = undefined extends T[K]
  ? T[K] | null
  : T[K];

/** The start of every design. The customer still has to say of which type it is. */
export const NEW_DESIGN: Omit<DesignContent, 'designType'> = {
  changes: {},
  stones: [],
  engravings: [],
  memoryEnabled: false,
  quantity: 1,
};

export function editDesign<T extends typeof NEW_DESIGN>(
  design: T,
  edit: DesignEdit,
): T {
  const sent = Object.entries(edit).filter(([, value]) => value !== undefined);
  return {
    ...design,
    ...Object.fromEntries(
      sent.map(([key, value]) => [key, value ?? undefined]),
    ),
  };
}

/** They say nothing about the ring itself. */
const LABELS: ReadonlySet<string> = new Set<keyof DesignContent>([
  'name',
  'quantity',
]);

export function changesRing(edit: DesignEdit): boolean {
  return Object.entries(edit).some(
    ([key, value]) => value !== undefined && !LABELS.has(key),
  );
}

/** What a Preset ring has that only a Custom ring may have; empty when it can stay a Preset. */
export function customOnlyParts(design: DesignContent): ErrorReason[] {
  const reasons: ErrorReason[] = [];
  const add = (field: string, message: string) =>
    reasons.push({ code: 'CUSTOM_ONLY', message, field });
  if (design.materialId !== undefined) {
    add('materialId', 'Đổi vật liệu của phôi cần chuyển sang thiết kế riêng');
  }
  if (design.ringSizeId !== undefined) {
    add('ringSizeId', 'Đổi size của phôi cần chuyển sang thiết kế riêng');
  }
  for (const measure of MEASURES) {
    if (design.changes[measure] === undefined) continue;
    add(
      `changes.${measure}`,
      'Đổi kích thước phôi cần chuyển sang thiết kế riêng',
    );
  }
  if (design.glbScale !== undefined) {
    add('glbScale', 'Chỉ thiết kế riêng mới có phôi tạo bằng AI');
  }
  design.stones.forEach(({ placements }, index) => {
    if (placements.length === 0) return;
    add(
      `stones[${index}].placements`,
      'Tự đặt vị trí đá cần chuyển sang thiết kế riêng',
    );
  });
  design.engravings.forEach(({ placement }, index) => {
    if (placement === undefined) return;
    add(
      `engravings[${index}].placement`,
      'Tự đặt vị trí khắc cần chuyển sang thiết kế riêng',
    );
  });
  return reasons;
}
