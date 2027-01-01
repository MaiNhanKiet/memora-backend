import type { ShortageChoice, StockLotKind } from '@app/contracts';

/** What the Manager said about a missing part. Neither a day nor `isUnavailable`: nothing yet. */
export interface ManagerAnswer {
  /** `YYYY-MM-DD` */
  readonly expectedAt?: string;
  readonly isUnavailable: boolean;
  /** For the customer. */
  readonly note?: string;
}

/** An open row of `ordering.material_shortages`. */
export interface StoredShortage extends ManagerAnswer {
  readonly id: string;
  readonly ringItemId: string;
  readonly itemNo: number;
  readonly kind: StockLotKind;
  readonly name: string;
  readonly positionCode?: string;
  readonly missingQuantity: number;
  readonly choice?: ShortageChoice;
  readonly createdAt: Date;
}

export function isAnswered({
  expectedAt,
  isUnavailable,
}: ManagerAnswer): boolean {
  return isUnavailable || expectedAt !== undefined;
}

/**
 * Cancelling is always possible: the shop cannot deliver what was paid for. `hasSubstitute`: another stone
 * can take the place of the missing one now.
 */
export function choicesFor(
  shortage: ManagerAnswer & Pick<StoredShortage, 'kind'>,
  hasSubstitute: boolean,
): ShortageChoice[] {
  if (!isAnswered(shortage)) return ['CANCEL'];
  return [
    ...(shortage.isUnavailable ? [] : (['WAIT'] as const)),
    ...(shortage.kind === 'GEMSTONE' && hasSubstitute
      ? (['SUBSTITUTE'] as const)
      : []),
    'CANCEL',
  ];
}
