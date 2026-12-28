import type { NodeEnvName } from '@app/config';

export interface ExperienceHealthReport {
  readonly ready: boolean;
  readonly postgres: 'up' | 'down';
  /** `rejected`: not a V3 database (the old `memora`, or the V3 migration was not run). */
  readonly database?: 'ok' | 'rejected';
  readonly runtimeRole?: 'ok' | 'rejected';
}

export interface ExperienceProbeFacts {
  readonly isV3: boolean;
  readonly superuser: boolean;
  readonly nodeEnv: NodeEnvName;
}

export function buildExperienceReadinessReport(
  facts: ExperienceProbeFacts,
): ExperienceHealthReport {
  const database = facts.isV3 ? 'ok' : 'rejected';
  const runtimeRole =
    facts.nodeEnv === 'production' && facts.superuser ? 'rejected' : 'ok';
  return {
    ready: database === 'ok' && runtimeRole === 'ok',
    postgres: 'up',
    database,
    runtimeRole,
  };
}

export function unavailableExperienceReport(): ExperienceHealthReport {
  return {
    ready: false,
    postgres: 'down',
  };
}
