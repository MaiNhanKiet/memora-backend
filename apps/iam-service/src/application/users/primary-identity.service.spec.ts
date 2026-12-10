import type { User } from '../../../generated/prisma/client';
import type { CustomerIdentityRepository } from '../../repositories/customer-identity.repository';
import { SECURITY_AUDIT_ACTION } from '../auth/security-audit';
import type { SecurityAuditService } from '../auth/security-audit.service';
import type { AuthorizationService } from '../authorization/authorization.service';
import { PrimaryIdentityService } from './primary-identity.service';

// Plan iam-guest-order-sync: sign-in decides "create" or "pending", never "link".
describe('PrimaryIdentityService.ensureForSession', () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  const adminId = '99999999-9999-4999-8999-999999999999';
  const guestId = '22222222-2222-4222-8222-222222222222';

  let identities: {
    findPrimaryByUserId: jest.Mock;
    ensurePrimaryForAccount: jest.Mock;
  };
  let authorization: { hasAnyRole: jest.Mock };
  let audit: { record: jest.Mock };
  let service: PrimaryIdentityService;

  beforeEach(() => {
    identities = {
      findPrimaryByUserId: jest.fn().mockResolvedValue(null),
      ensurePrimaryForAccount: jest.fn(),
    };
    authorization = { hasAnyRole: jest.fn().mockResolvedValue(true) };
    audit = { record: jest.fn() };
    service = new PrimaryIdentityService(
      identities as unknown as CustomerIdentityRepository,
      authorization as unknown as AuthorizationService,
      audit as unknown as SecurityAuditService,
    );
  });

  function user(overrides: Partial<User> = {}): User {
    return {
      id: userId,
      email: 'buyer@example.com',
      fullName: 'Buyer',
      phone: null,
      emailVerifiedAt: new Date('2026-12-01T00:00:00.000Z'),
      createdByUserId: null,
      ...overrides,
    } as User;
  }

  it('self-registered account with a guest identity stays pending: no primary, no audit', async () => {
    identities.ensurePrimaryForAccount.mockResolvedValue({
      kind: 'pending_guest_sync',
      guestIdentityId: guestId,
    });

    await service.ensureForSession(user());

    expect(identities.ensurePrimaryForAccount).toHaveBeenCalledWith(
      expect.objectContaining({ userId, deferToGuestSync: true }),
    );
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('self-registered account without a guest identity gets a new primary (audited)', async () => {
    identities.ensurePrimaryForAccount.mockResolvedValue({
      kind: 'created',
      identity: { id: guestId },
    });

    await service.ensureForSession(user());

    expect(audit.record).toHaveBeenCalledWith({
      userId,
      action: SECURITY_AUDIT_ACTION.PRIMARY_IDENTITY_CREATED,
      metadata: { customerIdentityId: guestId },
    });
  });

  it('admin-created account never waits for a guest identity (D3)', async () => {
    identities.ensurePrimaryForAccount.mockResolvedValue({
      kind: 'created',
      identity: { id: guestId },
    });

    await service.ensureForSession(user({ createdByUserId: adminId }));

    expect(identities.ensurePrimaryForAccount).toHaveBeenCalledWith(
      expect.objectContaining({ deferToGuestSync: false }),
    );
  });

  it('an account that already has a primary is untouched', async () => {
    identities.findPrimaryByUserId.mockResolvedValue({ id: guestId });

    await service.ensureForSession(user());

    expect(identities.ensurePrimaryForAccount).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('staff without the CUSTOMER role get nothing', async () => {
    authorization.hasAnyRole.mockResolvedValue(false);

    await service.ensureForSession(user({ createdByUserId: adminId }));

    expect(identities.ensurePrimaryForAccount).not.toHaveBeenCalled();
  });

  it('never blocks sign-in when provisioning fails (D5)', async () => {
    identities.ensurePrimaryForAccount.mockRejectedValue(new Error('db down'));

    await expect(service.ensureForSession(user())).resolves.toBeUndefined();
  });
});
