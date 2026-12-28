import {
  AFTER_SALES_PACKAGE,
  FULFILLMENT_PACKAGE,
  PERSONALIZATION_PACKAGE,
  PRODUCTION_PACKAGE,
} from '@app/contracts';

/**
 * gRPC protos hosted by commerce-service.
 * To expose a business API: add ONE entry for its proto here. main.ts reads this
 * list, so no other bootstrap change is needed. `file` is relative to `proto/`.
 */
export const COMMERCE_GRPC_PROTOS = [
  { package: 'grpc.health.v1', file: 'grpc/health/v1/health.proto' },
  { package: 'memora.commerce.v1', file: 'commerce/v1/catalog.proto' },
  { package: 'memora.commerce.v1', file: 'commerce/v1/pricing.proto' },
  { package: 'memora.commerce.v1', file: 'commerce/v1/cart.proto' },
  { package: 'memora.commerce.v1', file: 'commerce/v1/ordering.proto' },
  { package: 'memora.commerce.v1', file: 'commerce/v1/inventory.proto' },
  {
    package: PERSONALIZATION_PACKAGE,
    file: 'personalization/v1/personalization.proto',
  },
  { package: FULFILLMENT_PACKAGE, file: 'operations/v1/fulfillment.proto' },
  { package: PRODUCTION_PACKAGE, file: 'operations/v1/production.proto' },
  { package: AFTER_SALES_PACKAGE, file: 'operations/v1/after-sales.proto' },
] as const;
