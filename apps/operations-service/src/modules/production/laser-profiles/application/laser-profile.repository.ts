import type { LaserProfile } from '@app/contracts';

export const LASER_PROFILE_REPOSITORY = Symbol('LASER_PROFILE_REPOSITORY');
export const LASER_MATERIAL_CATALOG = Symbol('LASER_MATERIAL_CATALOG');

export interface LaserProfileFilters {
  code?: string;
  materialId?: string;
  machineCode?: string;
  personalizationType?: string;
  status?: string;
  page: number;
  limit: number;
}

export interface NewLaserProfile {
  code: string;
  materialId: string;
  machineCode: string;
  personalizationType: string;
  powerPct?: number;
  speedMmS?: number;
  frequencyKhz?: number;
  passes: number;
  focusOffsetMm?: number;
  expectedDepthMm: number;
  depthToleranceMm?: number;
  createdByUserId: string;
}

export interface LaserProfileRepository {
  list(
    filters: LaserProfileFilters,
  ): Promise<{ items: LaserProfile[]; total: number }>;
  /** Locks the code, assigns version_no = max + 1 and inserts a DRAFT row. */
  createDraft(input: NewLaserProfile): Promise<LaserProfile>;
  /** Locks the row; DRAFT -> ACTIVE. Throws 404 / 409 codes. */
  approve(input: {
    profileId: string;
    approvedByUserId: string;
    expectedUpdatedAt?: Date;
  }): Promise<LaserProfile>;
}

/** Commerce catalog: does the material exist? */
export interface LaserMaterialCatalog {
  assertMaterialExists(materialId: string): Promise<void>;
}
