import { Prisma } from '../../../../../generated/prisma/client';
import {
  CatalogRowChangedError,
  CatalogRowNotFoundError,
} from '../application/catalog-errors';

/** PostgreSQL stores microseconds and a JavaScript date only milliseconds. */
export function sameMoment(date: Date): { gte: Date; lt: Date } {
  return { gte: date, lt: new Date(date.getTime() + 1) };
}

/** An update whose `where` holds the version the caller has read. */
export async function versionedUpdate<T>(
  update: Promise<T>,
  find: () => Promise<unknown>,
): Promise<T> {
  try {
    return await update;
  } catch (error: unknown) {
    if (!isPrismaError(error, 'P2025')) throw error;
    if ((await find()) === null) throw new CatalogRowNotFoundError();
    throw new CatalogRowChangedError();
  }
}

export function isPrismaError(error: unknown, code: string): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === code
  );
}
