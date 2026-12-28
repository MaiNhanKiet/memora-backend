/**
 * gRPC protos hosted by commerce-service.
 * To expose a business API: add ONE entry for its proto here. main.ts reads this
 * list, so no other bootstrap change is needed. Only V3 domains are hosted: the
 * protos of src/legacy come back rewritten, each with its own step. `file` is relative to `proto/`.
 */
export const COMMERCE_GRPC_PROTOS = [
  { package: 'grpc.health.v1', file: 'grpc/health/v1/health.proto' },
] as const;
