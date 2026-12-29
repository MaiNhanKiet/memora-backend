/**
 * gRPC protos hosted by commerce-service.
 * To expose a business API: add ONE entry for its proto here. main.ts reads this
 * list, so no other bootstrap change is needed. Only V3 domains are hosted: the
 * protos of src/legacy come back rewritten, each with its own step. `file` is relative to `proto/`.
 */
export const COMMERCE_GRPC_PROTOS = [
  { package: 'grpc.health.v1', file: 'grpc/health/v1/health.proto' },
  { package: 'memora.catalog.v1', file: 'catalog/v1/catalog.proto' },
  { package: 'memora.pricing.v1', file: 'pricing/v1/pricing.proto' },
  { package: 'memora.inventory.v1', file: 'inventory/v1/inventory.proto' },
  {
    package: 'memora.inventory.v1',
    file: 'inventory/v1/workshop-blank.proto',
  },
  { package: 'memora.design.v1', file: 'design/v1/blank.proto' },
  { package: 'memora.design.v1', file: 'design/v1/cart.proto' },
  { package: 'memora.design.v1', file: 'design/v1/design.proto' },
  { package: 'memora.design.v1', file: 'design/v1/quote.proto' },
  {
    package: 'memora.personalization.v1',
    file: 'personalization/v1/engraving.proto',
  },
  {
    package: 'memora.personalization.v1',
    file: 'personalization/v1/print-capture.proto',
  },
  {
    package: 'memora.personalization.v1',
    file: 'personalization/v1/ring-engraving.proto',
  },
  { package: 'memora.ordering.v1', file: 'ordering/v1/memory-ring.proto' },
  { package: 'memora.ordering.v1', file: 'ordering/v1/ordering.proto' },
  { package: 'memora.ordering.v1', file: 'ordering/v1/refund.proto' },
  { package: 'memora.ordering.v1', file: 'ordering/v1/shortage.proto' },
  { package: 'memora.production.v1', file: 'production/v1/production.proto' },
  {
    package: 'memora.fulfillment.v1',
    file: 'fulfillment/v1/delivery-area.proto',
  },
  {
    package: 'memora.fulfillment.v1',
    file: 'fulfillment/v1/delivery-booking.proto',
  },
  {
    package: 'memora.fulfillment.v1',
    file: 'fulfillment/v1/delivery-request.proto',
  },
  {
    package: 'memora.fulfillment.v1',
    file: 'fulfillment/v1/handover-code.proto',
  },
  {
    package: 'memora.fulfillment.v1',
    file: 'fulfillment/v1/shipper-schedule.proto',
  },
  {
    package: 'memora.fulfillment.v1',
    file: 'fulfillment/v1/shipper-trip.proto',
  },
  {
    package: 'memora.fulfillment.v1',
    file: 'fulfillment/v1/staff-delivery.proto',
  },
  {
    package: 'memora.fulfillment.v1',
    file: 'fulfillment/v1/trip-planning.proto',
  },
  {
    package: 'memora.aftersales.v1',
    file: 'after-sales/v1/service-price.proto',
  },
  { package: 'memora.aftersales.v1', file: 'after-sales/v1/claim.proto' },
] as const;
