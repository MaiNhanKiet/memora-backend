import type { ManagerAnswer } from '../../shared/domain/shortage';

export function isSameAnswer(a: ManagerAnswer, b: ManagerAnswer): boolean {
  return (
    a.expectedAt === b.expectedAt &&
    a.isUnavailable === b.isUnavailable &&
    a.note === b.note
  );
}

/** A customer who waits agreed to a day. When it moves later or never comes, they are asked again. */
export function asksAgain(before: ManagerAnswer, after: ManagerAnswer) {
  return (
    after.isUnavailable || (after.expectedAt ?? '') > (before.expectedAt ?? '')
  );
}
