/**
 * gRPC protos hosted by experience-service.
 * To expose a business API: add ONE entry for its proto here. main.ts reads this
 * list, so no other bootstrap change is needed. `file` is relative to `proto/`.
 */
export const EXPERIENCE_GRPC_PROTOS = [
  { package: 'grpc.health.v1', file: 'grpc/health/v1/health.proto' },
  { package: 'memora.experience.v1', file: 'experience/v1/memory.proto' },
  { package: 'memora.experience.v1', file: 'experience/v1/knowledge.proto' },
  { package: 'memora.experience.v1', file: 'experience/v1/consultation.proto' },
  { package: 'memora.experience.v1', file: 'experience/v1/platform.proto' },
  { package: 'memora.experience.v1', file: 'experience/v1/data-rights.proto' },
  {
    package: 'memora.experience.v1',
    file: 'experience/v1/notification.proto',
  },
] as const;
