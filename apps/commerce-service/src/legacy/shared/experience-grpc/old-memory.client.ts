import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';

// The old calls of the memory service. `experience/v1/memory.proto` does not have them any more; they are
// only here so that the old code still compiles until it is removed.

export interface ActivateMemoryAfterHandoverRequest {
  orderId: string;
  ringItemId: string;
  handoverId: string;
}

export interface OldMemoryServiceClient {
  activateMemoryAfterHandover(
    request: ActivateMemoryAfterHandoverRequest,
    metadata?: Metadata,
  ): Observable<{ activated: boolean; reason?: string }>;
  setCardArTarget(
    request: { ringItemId: string; arTargetAssetKey: string },
    metadata?: Metadata,
  ): Observable<{ updated: boolean }>;
}
