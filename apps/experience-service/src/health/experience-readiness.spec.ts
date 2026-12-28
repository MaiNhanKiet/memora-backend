import { buildExperienceReadinessReport } from './experience-readiness';

describe('buildExperienceReadinessReport', () => {
  it('is ready on a V3 database only', () => {
    const facts = { superuser: false, nodeEnv: 'production' as const };
    expect(buildExperienceReadinessReport({ ...facts, isV3: true }).ready).toBe(
      true,
    );
    expect(buildExperienceReadinessReport({ ...facts, isV3: false })).toEqual({
      ready: false,
      postgres: 'up',
      database: 'rejected',
      runtimeRole: 'ok',
    });
  });

  it('refuses a superuser in production only', () => {
    expect(
      buildExperienceReadinessReport({
        isV3: true,
        superuser: true,
        nodeEnv: 'production',
      }),
    ).toMatchObject({ ready: false, runtimeRole: 'rejected' });
    expect(
      buildExperienceReadinessReport({
        isV3: true,
        superuser: true,
        nodeEnv: 'development',
      }).ready,
    ).toBe(true);
  });
});
