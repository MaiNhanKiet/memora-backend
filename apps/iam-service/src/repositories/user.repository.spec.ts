import { buildUserListWhere, escapeLikePattern } from './user.repository';

const STAFF_ROLE = { role: { code: { not: 'CUSTOMER' } } };

describe('buildUserListWhere', () => {
  it('is empty without filters', () => {
    expect(buildUserListWhere({})).toEqual({});
  });

  it('isStaff means a role other than CUSTOMER', () => {
    expect(buildUserListWhere({ isStaff: true }).AND).toEqual([
      { userRoles: { some: STAFF_ROLE } },
    ]);
    expect(buildUserListWhere({ isStaff: false }).AND).toEqual([
      { userRoles: { none: STAFF_ROLE } },
    ]);
  });

  it('combines the role code, status and account type', () => {
    expect(
      buildUserListWhere({
        status: 'INACTIVE',
        accountType: 'REGISTERED',
        roleCode: 'DELIVERY_STAFF',
      }),
    ).toEqual({
      status: 'INACTIVE',
      accountType: 'REGISTERED',
      AND: [{ userRoles: { some: { role: { code: 'DELIVERY_STAFF' } } } }],
    });
  });

  it('searches email and name, and the phone only when the text can be one', () => {
    expect(buildUserListWhere({ query: 'an_' }).OR).toEqual([
      { email: { contains: 'an\\_', mode: 'insensitive' } },
      { fullName: { contains: 'an\\_', mode: 'insensitive' } },
    ]);
    expect(
      buildUserListWhere({ query: '0912', phoneQuery: '+84912' }).OR,
    ).toContainEqual({ phone: { contains: '+84912' } });
  });
});

describe('escapeLikePattern', () => {
  it('escapes wildcards', () => {
    expect(escapeLikePattern('50%_a\\')).toBe('50\\%\\_a\\\\');
  });
});
