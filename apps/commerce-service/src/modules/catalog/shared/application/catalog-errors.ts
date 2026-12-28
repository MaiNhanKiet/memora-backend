import { ConflictException, NotFoundException } from '@nestjs/common';

/** The code or the SKU is taken. */
export class CatalogKeyExistsError extends Error {}

export class CatalogRowNotFoundError extends Error {}

/** Another request saved the row after it was read. */
export class CatalogRowChangedError extends Error {}

/** Turns the errors above into the answers of one entity. */
export async function refuse<T>(
  work: Promise<T>,
  reasons: { exists?: string; notFound?: string; changed?: string },
): Promise<T> {
  try {
    return await work;
  } catch (error: unknown) {
    if (error instanceof CatalogKeyExistsError) {
      throw new ConflictException(reasons.exists);
    }
    if (error instanceof CatalogRowNotFoundError) {
      throw new NotFoundException(reasons.notFound);
    }
    if (error instanceof CatalogRowChangedError) {
      throw new ConflictException(reasons.changed);
    }
    throw error;
  }
}
