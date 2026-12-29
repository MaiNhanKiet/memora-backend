import { WORK_ORDER_LIMITS } from '@app/contracts';
import type {
  StoredClaim,
  UsedStone,
} from '../../claims-shared/domain/stored-claim';

/** Of every place of the ring together: two services can take stones of the same one. */
export function stonesOf({ lines }: Pick<StoredClaim, 'lines'>): UsedStone[] {
  const sums = new Map<string, number>();
  for (const { componentId, quantity } of lines.flatMap(
    ({ stones }) => stones,
  )) {
    sums.set(componentId, (sums.get(componentId) ?? 0) + quantity);
  }
  return [...sums].map(([componentId, quantity]) => ({
    componentId,
    quantity,
  }));
}

/** What the Jeweler has to do, one service a line. Nothing about the customer, and no amount. */
export function instructionsFor(
  { lines }: Pick<StoredClaim, 'lines'>,
  nameOf: (componentId: string) => string,
): string {
  const text = lines
    .map(({ serviceName, quantity, metalGrams, stones, note }) =>
      [
        `- ${quantity > 1 ? `${quantity} × ` : ''}${serviceName}`,
        ...(metalGrams ? [`${metalGrams.replace('.', ',')} g kim loại`] : []),
        ...stones.map(
          (stone) => `${stone.quantity} × ${nameOf(stone.componentId)}`,
        ),
        ...(note ? [note] : []),
      ].join('; '),
    )
    .join('\n');
  const limit = WORK_ORDER_LIMITS.INSTRUCTIONS_LENGTH;
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}
