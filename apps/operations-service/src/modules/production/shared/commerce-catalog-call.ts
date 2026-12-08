import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { status as GrpcStatus } from '@grpc/grpc-js';
import { firstValueFrom, timeout, type Observable } from 'rxjs';

export const COMMERCE_CATALOG_TIMEOUT_MS = 5000;
export const COMMERCE_UNAVAILABLE = 'COMMERCE_UNAVAILABLE';

function readGrpcCode(error: unknown): number | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = error.code;
    return typeof code === 'number' ? code : undefined;
  }
  return undefined;
}

/**
 * One Commerce catalog call: gRPC NOT_FOUND -> 404 with `notFoundCode`; any other
 * failure (including a timeout) -> 503 COMMERCE_UNAVAILABLE so callers fail closed.
 */
export async function callCommerceCatalog<T>(
  call: Observable<T>,
  notFoundCode: string,
): Promise<T> {
  try {
    return await firstValueFrom(
      call.pipe(timeout(COMMERCE_CATALOG_TIMEOUT_MS)),
    );
  } catch (error: unknown) {
    if (readGrpcCode(error) === GrpcStatus.NOT_FOUND) {
      throw new NotFoundException(notFoundCode);
    }
    throw new ServiceUnavailableException(COMMERCE_UNAVAILABLE);
  }
}
