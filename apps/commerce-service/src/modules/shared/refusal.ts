import type { HttpStatus } from '@nestjs/common';
import { ReasonedException, type ErrorReason } from '@app/common';

/** Thrown inside a transaction, nothing of it is saved. `code` is a stable code of the contracts. */
export class Refusal extends Error {
  constructor(
    readonly code: string,
    readonly details?: readonly ErrorReason[],
  ) {
    super(code);
  }
}

/** What a person reads when there are no details, by code. */
export type RefusalTexts = Readonly<
  Record<string, { readonly status: HttpStatus; readonly message: string }>
>;

export async function answerRefusals<T>(
  texts: RefusalTexts,
  work: () => Promise<T>,
): Promise<T> {
  try {
    return await work();
  } catch (error: unknown) {
    if (!(error instanceof Refusal)) throw error;
    const { code, details } = error;
    const { status, message } = texts[code];
    throw new ReasonedException(status, code, details ?? [{ code, message }]);
  }
}
