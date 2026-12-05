import type { MaterialAllocationProof } from '@app/contracts';

export const MATERIAL_ALLOCATION_PROOF = Symbol('MATERIAL_ALLOCATION_PROOF');
export interface MaterialAllocationProofReader {
  get(attemptId: string): Promise<MaterialAllocationProof>;
}
