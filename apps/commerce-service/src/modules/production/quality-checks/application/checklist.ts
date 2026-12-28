import { HttpStatus } from '@nestjs/common';
import { ReasonedException } from '@app/common';
import {
  WORK_ORDER_REASONS,
  type QcChecklist,
  type QcResult,
} from '@app/contracts';
import { invalid } from '../../../shared/ring-configuration';
import type { StoredWorkOrder } from '../../shared/domain/stored-work-order';

/**
 * Every item of this ring has an answer, and a ring that passed has nothing wrong. What the ring does
 * not have, stones or an engraving, is left out.
 */
export function readChecklist(
  { parts, engravings }: Pick<StoredWorkOrder, 'parts' | 'engravings'>,
  result: QcResult,
  given: QcChecklist | undefined,
): QcChecklist {
  const items: (keyof QcChecklist)[] = [
    'size',
    'material',
    'surface',
    ...(parts.some(({ componentType }) => componentType === 'GEMSTONE')
      ? (['stones'] as const)
      : []),
    ...(engravings.length > 0 ? (['engraving'] as const) : []),
  ];
  const wrong = items.flatMap((item) => {
    const answer = given?.[item];
    if (typeof answer !== 'boolean') {
      return [invalid(`checklist.${item}`, 'chưa được kiểm tra')];
    }
    return result === 'PASSED' && !answer
      ? [invalid(`checklist.${item}`, 'không đạt nên nhẫn không thể đạt')]
      : [];
  });
  if (wrong.length > 0) {
    throw new ReasonedException(
      HttpStatus.BAD_REQUEST,
      WORK_ORDER_REASONS.DATA_INVALID,
      wrong,
    );
  }
  return Object.fromEntries(items.map((item) => [item, given?.[item]]));
}
