import { accountUser, guestUser } from '../../../test/user.fixture';
import { buildDataSubjectProfileExport } from './data-subject-export.service';

const NOW = new Date('2026-12-27T02:00:00.000Z');

describe('buildDataSubjectProfileExport', () => {
  it('exports the profile and the verified email, never a credential', () => {
    const result = buildDataSubjectProfileExport(
      accountUser({ googleSub: 'google-subject' }),
      NOW,
    );

    expect(result.verifiedEmail).toBe('ada@example.test');
    expect(JSON.parse(result.dataJson)).toMatchObject({
      generatedAt: NOW.toISOString(),
      user: { fullName: 'Ada', email: 'ada@example.test' },
    });
    expect(result.dataJson).not.toMatch(/stored-hash|google-subject/);
  });

  it('has no verified email for a guest', () => {
    expect(buildDataSubjectProfileExport(guestUser(), NOW)).not.toHaveProperty(
      'verifiedEmail',
    );
  });
});
