export const JEWELER_SKILLS_REPOSITORY = Symbol('JEWELER_SKILLS_REPOSITORY');
export const JEWELER_SKILL_ELIGIBILITY = Symbol('JEWELER_SKILL_ELIGIBILITY');

export interface JewelerSkillRecord {
  id: string;
  jeweler_user_id: string;
  skill_code: string;
  level: number;
  active: boolean;
  verified_by_user_id: string | null;
  verified_at: Date | null;
  expires_at: Date | null;
  notes: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface JewelerSkillListQuery {
  jewelerId?: string;
  skillCode?: string;
  active?: boolean;
  effectiveOnly: boolean;
  now: Date;
  page: number;
  limit: number;
}

export interface JewelerSkillUpsertInput {
  jewelerId: string;
  skillCode: string;
  level: number;
  active: boolean;
  expiresAt: Date | null;
  notes: string | null;
  expectedUpdatedAt?: Date;
  actorId: string;
  now: Date;
}

export interface JewelerSkillsRepository {
  list(
    query: JewelerSkillListQuery,
  ): Promise<{ items: JewelerSkillRecord[]; total: number }>;
  /** Throws ConflictException(JEWELER_SKILL_CHANGED) on a stale expectedUpdatedAt. */
  upsert(input: JewelerSkillUpsertInput): Promise<JewelerSkillRecord>;
}

export interface JewelerSkillEligibility {
  canExecuteSteps(userId: string): Promise<boolean>;
}
