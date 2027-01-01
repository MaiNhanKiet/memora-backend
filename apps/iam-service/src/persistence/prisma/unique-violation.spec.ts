import { uniqueViolation } from '../../../test/unique-violation.fixture';
import {
  IAM_UNIQUE,
  isUniqueViolation,
  violatedUniqueConstraint,
} from './unique-violation';

describe('violatedUniqueConstraint', () => {
  it('names a partial unique index', () => {
    expect(
      violatedUniqueConstraint(uniqueViolation('users_email_verified_uq')),
    ).toBe(IAM_UNIQUE.VERIFIED_EMAIL);
  });

  it('is still a unique violation when the name is missing', () => {
    expect(violatedUniqueConstraint(uniqueViolation())).toBe('');
    expect(isUniqueViolation(uniqueViolation())).toBe(true);
  });

  it('ignores every other error', () => {
    expect(isUniqueViolation(new Error('other'))).toBe(false);
    expect(isUniqueViolation(undefined)).toBe(false);
  });
});
