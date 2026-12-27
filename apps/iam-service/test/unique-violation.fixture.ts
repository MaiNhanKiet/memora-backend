import { Prisma } from '../generated/prisma/client';

/** P2002 in the shape the `pg` driver adapter gives it. */
export function uniqueViolation(
  index?: string,
): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
    meta: {
      driverAdapterError: {
        cause: index === undefined ? {} : { constraint: { index } },
      },
    },
  });
}
