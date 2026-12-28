import type { Prisma } from '../../../../../generated/prisma/client';

/** One entry of `ai_versions` in `design_config` (Design document, 4.1). */
export interface StoredAiVersion {
  user_input: string;
  reference_asset_id?: string;
  /** The shape as the analyzer described it. */
  analysis: Prisma.JsonValue;
  prompt: string;
  glb_asset_id: string;
  created_at: string;
}

/** Oldest first. */
export function readAiVersions(config: Prisma.JsonValue): StoredAiVersion[] {
  const { ai_versions } = config as { ai_versions?: StoredAiVersion[] };
  return Array.isArray(ai_versions) ? ai_versions : [];
}
