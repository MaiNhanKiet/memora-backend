import type { ErrorReason } from '@app/common';
import { RING_BLOCK_CODES, type PricedEngravingType } from '@app/contracts';
import type { RingEngraving, RingPart } from './stored-work-order';

const ENGRAVING_NAMES: Readonly<Record<PricedEngravingType, string>> = {
  TEXT: 'chữ',
  SOUNDWAVE: 'sóng âm',
  FINGERPRINT: 'vân tay',
};

/**
 * Everything that keeps a ring from being given to a Jeweler (PRO-01). Empty: it is ready. The list
 * of rings and the refusal to assign one both ask here; `READY_TO_ASSIGN` in Ordering counts the same.
 */
export function ringBlocks({
  parts,
  engravings,
}: {
  readonly parts: readonly RingPart[];
  readonly engravings: readonly RingEngraving[];
}): ErrorReason[] {
  return [
    ...parts.flatMap((part) => partBlock(part, false)),
    ...engravings
      .filter(({ status }) => status !== 'CONFIRMED')
      .map(({ id, engravingType, zoneCode, status }) => ({
        code: RING_BLOCK_CODES.ENGRAVING_NOT_CONFIRMED,
        message: `Khắc ${ENGRAVING_NAMES[engravingType]} (${zoneCode}) ${
          status === 'WAITING_CONTENT'
            ? 'chưa có nội dung'
            : 'chưa được khách xác nhận'
        }`,
        field: id,
      })),
  ];
}

/** Parts that are missing. `mustBeReceived`: a part that is only held for the ring is missing too. */
export function partBlocks(
  parts: readonly RingPart[],
  { mustBeReceived }: { readonly mustBeReceived: boolean },
): ErrorReason[] {
  return parts.flatMap((part) => partBlock(part, mustBeReceived));
}

/**
 * A ring that is repaired is whole apart from what the repair changes, also when its old parts were never
 * written down: only what is held for the repair can be in the way.
 */
export function repairBlocks(
  parts: readonly RingPart[],
  { mustBeReceived }: { readonly mustBeReceived: boolean },
): ErrorReason[] {
  return parts.flatMap((part) => heldBlock(part, mustBeReceived));
}

function partBlock(part: RingPart, mustBeReceived: boolean): ErrorReason[] {
  const block = (code: string, message: string) => [
    { code, message, field: part.componentId },
  ];
  if (part.componentType === 'CUSTOM_BLANK') {
    switch (part.workshopBlank?.status) {
      case undefined:
        return block(
          RING_BLOCK_CODES.WORKSHOP_BLANK_NOT_ORDERED,
          'Chưa đặt phôi ở xưởng',
        );
      case 'ORDERED':
        return block(
          RING_BLOCK_CODES.WORKSHOP_BLANK_NOT_READY,
          'Phôi đặt xưởng chưa về hoặc chưa kiểm tra đạt',
        );
      case 'QC_PASSED':
        return mustBeReceived
          ? block(
              RING_BLOCK_CODES.PART_NOT_RECEIVED,
              'Chưa bấm nhận phôi đặt xưởng',
            )
          : [];
      case 'ISSUED':
        return [];
    }
  }
  const covered = part.allocations.reduce(
    (sum, item) => sum + item.quantity,
    0,
  );
  if (covered < part.quantity) {
    return block(
      RING_BLOCK_CODES.PART_MISSING,
      `Chưa giữ được ${part.quantity - covered} × ${nameOf(part)}`,
    );
  }
  return heldBlock(part, mustBeReceived);
}

function heldBlock(part: RingPart, mustBeReceived: boolean): ErrorReason[] {
  const block = (code: string, message: string) => [
    { code, message, field: part.componentId },
  ];
  const name = nameOf(part);
  const held = part.allocations.filter(({ status }) => status === 'RESERVED');
  const blocked = held.find(({ isLotBlocked }) => isLotBlocked);
  if (blocked) {
    return block(
      RING_BLOCK_CODES.PART_LOT_BLOCKED,
      `Lô ${blocked.lotCode} của ${name} đang bị khóa`,
    );
  }
  return mustBeReceived && held.length > 0
    ? block(RING_BLOCK_CODES.PART_NOT_RECEIVED, `Chưa bấm nhận ${name}`)
    : [];
}

function nameOf({ item, positionCode }: RingPart): string {
  return `${item?.name ?? ''}${positionCode ? ` (${positionCode})` : ''}`;
}
