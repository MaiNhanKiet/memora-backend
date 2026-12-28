import { HttpException, type HttpStatus } from '@nestjs/common';
import { Metadata } from '@grpc/grpc-js';
import type { ErrorReason } from './error-codes';

/** Binary (`-bin`), because the messages are Vietnamese. */
export const ERROR_REASONS_METADATA_KEY = 'memora-error-reasons-bin';

/**
 * Peers accept about 8 KB of metadata by default. This leaves room for base64 (4/3) and for
 * everything else in the trailers.
 */
const MAX_REASONS_BYTES = 4096;

export const MORE_REASONS_CODE = 'MORE_ERRORS';

/**
 * One refusal with every reason for it. Thrown by a use case; `GrpcExceptionFilter` sends the
 * reasons in the trailers, `mapGrpcErrorToHttpException` turns them into the same exception, and
 * the client reads them in `details`. `message` is the stable code.
 *
 * `status` is a 4xx of the gRPC mapping: 400, 409, 412…
 */
export class ReasonedException extends HttpException {
  constructor(
    status: HttpStatus,
    message: string,
    readonly reasons: readonly ErrorReason[],
  ) {
    super({ statusCode: status, message, details: reasons }, status);
  }
}

/** A copy with only the public keys, or `undefined` when the value has another shape. */
export function toErrorReason(value: unknown): ErrorReason | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const { code, message, field } = value as Record<string, unknown>;
  if (typeof code !== 'string' || typeof message !== 'string') return undefined;
  if (field === undefined) return { code, message };
  return typeof field === 'string' ? { code, message, field } : undefined;
}

/** Whole reasons, as many as fit; the last one then says how many were left out. */
export function writeErrorReasons(reasons: readonly ErrorReason[]): Metadata {
  const encode = (items: readonly ErrorReason[]) =>
    Buffer.from(JSON.stringify(items), 'utf8');
  let kept = reasons.length;
  let bytes = encode(reasons);
  while (bytes.length > MAX_REASONS_BYTES && kept > 0) {
    kept -= 1;
    bytes = encode([
      ...reasons.slice(0, kept),
      {
        code: MORE_REASONS_CODE,
        message: `Còn ${reasons.length - kept} lỗi khác`,
      },
    ]);
  }
  const metadata = new Metadata();
  metadata.set(ERROR_REASONS_METADATA_KEY, bytes);
  return metadata;
}

/** Empty when the error carries no reasons this version can read. */
export function readErrorReasons(metadata: unknown): ErrorReason[] {
  if (!(metadata instanceof Metadata)) return [];
  const [bytes] = metadata.get(ERROR_REASONS_METADATA_KEY);
  if (!Buffer.isBuffer(bytes)) return [];
  try {
    const items: unknown = JSON.parse(bytes.toString('utf8'));
    return Array.isArray(items)
      ? items.flatMap((item) => toErrorReason(item) ?? [])
      : [];
  } catch {
    return [];
  }
}
