import { WORK_ORDER_LIMITS } from '@app/contracts';
import {
  CLAIM_ACTION,
  lastOf,
  type StoredClaim,
  type UsedStone,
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

/**
 * For a ring that is made again. What to make is in the work order as for a new ring; here is why. The note of
 * the proposal is for the customer, so it is not here.
 */
export function exchangeInstructions(
  claim: Pick<StoredClaim, 'received' | 'history'>,
): string {
  const { received } = claim;
  const stopped = textOf(lastOf(claim, CLAIM_ACTION.WORK_STOPPED)?.changes);
  return shorten(
    [
      'Làm lại nhẫn mới đúng thiết kế, chất liệu, đá và nội dung khắc đã chốt.',
      ...(received ? [`Tình trạng nhẫn cũ: ${received.condition}`] : []),
      ...(stopped ? [`Lần làm trước đã dừng vì: ${stopped}`] : []),
    ].join('\n'),
  );
}

function textOf(
  changes: Readonly<Record<string, unknown>> | undefined,
): string | undefined {
  return typeof changes?.reason === 'string' ? changes.reason : undefined;
}

function shorten(text: string): string {
  const limit = WORK_ORDER_LIMITS.INSTRUCTIONS_LENGTH;
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

/** What the Jeweler has to do, one service a line. Nothing about the customer, and no amount. */
export function instructionsFor(
  { lines }: Pick<StoredClaim, 'lines'>,
  nameOf: (componentId: string) => string,
): string {
  return shorten(
    lines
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
      .join('\n'),
  );
}
