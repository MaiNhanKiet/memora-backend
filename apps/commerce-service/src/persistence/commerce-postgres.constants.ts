export { COMMERCE_OWNED_SCHEMAS as COMMERCE_POSTGRES_SCHEMAS } from '@app/config';

// The sum of the two pools of the former commerce-service and operations-service: some use cases
// call this same service over gRPC while they hold a transaction.
export const COMMERCE_POOL_MAX = 20;
