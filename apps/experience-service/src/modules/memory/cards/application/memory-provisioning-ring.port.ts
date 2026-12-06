import type { GetRingItemDetailsRequest } from '@app/contracts';

export const MEMORY_PROVISIONING_RING = Symbol('MEMORY_PROVISIONING_RING');

export interface MemoryProvisioningRing {
  readonly personalizationPackage: string;
  readonly memoryEnabled: boolean;
}

export interface MemoryProvisioningRingReader {
  find(
    request: GetRingItemDetailsRequest,
  ): Promise<MemoryProvisioningRing | undefined>;
}
