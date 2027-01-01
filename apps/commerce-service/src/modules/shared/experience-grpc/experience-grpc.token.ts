/**
 * The gRPC connection from Commerce to Experience. Optional: without EXPERIENCE_GRPC_URL and
 * EXPERIENCE_INTERNAL_GRPC_SECRET each caller uses its own fallback.
 */
export const EXPERIENCE_GRPC = Symbol('EXPERIENCE_GRPC');
