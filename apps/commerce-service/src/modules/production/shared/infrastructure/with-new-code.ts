import { Prisma } from '../../../../../generated/prisma/client';

const CODE_ATTEMPTS = 5;

/**
 * Runs the whole transaction again when the code it made is taken; `work` makes a new one each time.
 * Its other unique keys are checked by `work` itself, so another attempt gives the right refusal.
 */
export async function withNewCode<T>(work: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await work();
    } catch (error: unknown) {
      const isTaken =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002';
      if (!isTaken || attempt === CODE_ATTEMPTS) throw error;
    }
  }
}
