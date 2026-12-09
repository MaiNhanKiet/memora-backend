import { BadRequestException } from '@nestjs/common';

export interface DraftGemstoneRow {
  readonly id: string;
  readonly slotIndex: number;
  readonly groupId: string;
  readonly optionId: string;
  readonly certifiedGemstoneId: string | null;
}

export interface DraftGemstoneOption {
  readonly optionId: string;
  readonly groupId: string;
  readonly certifiedRequired: boolean;
}

/**
 * ORDER-009 (V1/V2): which stone rows of a DRAFT version change option. Same slots only (no add or
 * remove), ordinary options only, option compatible with the slot's group for the version's
 * variant. Certified stones are never touched. Returns only rows whose option really changes.
 */
export function planDraftGemstoneChanges(
  rows: readonly DraftGemstoneRow[],
  selections: readonly { slotNumber: number; gemstoneOptionId: string }[],
  options: readonly DraftGemstoneOption[],
): { rowId: string; optionId: string }[] {
  const seen = new Set<number>();
  const changes: { rowId: string; optionId: string }[] = [];
  for (const selection of selections) {
    if (seen.has(selection.slotNumber)) {
      throw new BadRequestException(
        `Slot #${selection.slotNumber} is selected more than once`,
      );
    }
    seen.add(selection.slotNumber);
    const optionId = selection.gemstoneOptionId.toLowerCase();
    const matches = rows.filter(
      (row) => row.slotIndex === selection.slotNumber,
    );
    const compatible = matches.filter((row) =>
      options.some(
        (option) =>
          option.optionId === optionId && option.groupId === row.groupId,
      ),
    );
    if (matches.length === 0) {
      throw new BadRequestException(
        `Slot #${selection.slotNumber} does not belong to this version`,
      );
    }
    const target =
      matches.length === 1
        ? matches[0]
        : compatible.length === 1
          ? compatible[0]
          : undefined;
    if (!target) {
      throw new BadRequestException(
        `Gemstone option is not compatible with slot #${selection.slotNumber}`,
      );
    }
    if (target.certifiedGemstoneId !== null) {
      if (target.optionId === optionId) continue;
      throw new BadRequestException(
        `Slot #${selection.slotNumber} holds a certified gemstone that cannot be changed here`,
      );
    }
    const option = options.find(
      (candidate) =>
        candidate.optionId === optionId && candidate.groupId === target.groupId,
    );
    if (!option) {
      throw new BadRequestException(
        `Gemstone option is not compatible with slot #${selection.slotNumber}`,
      );
    }
    if (option.certifiedRequired) {
      throw new BadRequestException(
        `Slot #${selection.slotNumber}: a certified gemstone option cannot be selected here`,
      );
    }
    if (target.optionId !== optionId) {
      changes.push({ rowId: target.id, optionId });
    }
  }
  return changes;
}
