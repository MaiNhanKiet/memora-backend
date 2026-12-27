import {
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  GUEST_ID,
  PHONE,
  USER_ID,
  accountUser,
  guestUser,
} from '../../../test/user.fixture';
import { uniqueViolation } from '../../../test/unique-violation.fixture';
import type { GuestMergeRepository } from '../../repositories/guest-merge.repository';
import type { UserRepository } from '../../repositories/user.repository';
import type { RedisPhoneProofStore } from '../../persistence/redis/phone-proof.store';
import { PhoneProofService } from '../auth/phone-proof.service';
import { SECURITY_AUDIT_ACTION } from '../auth/security-audit';
import type { SecurityAuditService } from '../auth/security-audit.service';
import type { GuestAccessService } from './guest-access.service';
import { PhoneVerificationService } from './phone-verification.service';

const COUNTS = {
  ringDesigns: 1,
  orders: 2,
  engravingSources: 0,
  payments: 0,
  notifications: 0,
  notificationsDropped: 0,
  chatMessages: 0,
  assets: 0,
  auditEvents: 0,
};
const verifiedAccount = accountUser({
  phone: PHONE,
  phoneVerifiedAt: new Date(),
});

/** The real single-use rule over an in-memory store. */
function realProofs(): PhoneProofService {
  const used = new Set<string>();
  return new PhoneProofService(
    { verify: (token) => Promise.resolve({ proofId: token, phone: PHONE }) },
    {
      claim: (id: string) => {
        const isNew = !used.has(id);
        used.add(id);
        return Promise.resolve(isNew);
      },
      release: (id: string) => {
        used.delete(id);
        return Promise.resolve();
      },
    } as unknown as RedisPhoneProofStore,
  );
}

function setup(proofService?: PhoneProofService) {
  const spent: boolean[] = [];
  const users = {
    findByVerifiedPhone: jest.fn().mockResolvedValue(null),
    updateById: jest.fn().mockResolvedValue(verifiedAccount),
  };
  const merges = {
    summarizeGuestData: jest
      .fn()
      .mockResolvedValue({ orderCount: 2, designCount: 1 }),
    merge: jest
      .fn()
      .mockResolvedValue({ user: verifiedAccount, counts: COUNTS }),
  };
  const proofs = {
    withProof: async (
      _token: string,
      use: (phone: string) => Promise<{ spent: boolean; result: unknown }>,
    ) => {
      const outcome = await use(PHONE);
      spent.push(outcome.spent);
      return outcome.result;
    },
  };
  const guestAccess = {
    revokeAccessForGuest: jest.fn().mockResolvedValue(undefined),
  };
  const audit = { record: jest.fn() };
  const service = new PhoneVerificationService(
    users as unknown as UserRepository,
    merges as unknown as GuestMergeRepository,
    proofService ?? (proofs as unknown as PhoneProofService),
    guestAccess as unknown as GuestAccessService,
    audit as unknown as SecurityAuditService,
  );
  const verify = (mergeGuestData = false, roleCodes = ['CUSTOMER']) =>
    service.verifyMyPhone({
      account: { id: USER_ID, roleCodes },
      firebaseIdToken: 'token',
      mergeGuestData,
    });
  return { verify, users, merges, guestAccess, audit, spent };
}

describe('PhoneVerificationService.verifyMyPhone', () => {
  it('sets a phone nobody owns', async () => {
    const t = setup();

    await expect(t.verify()).resolves.toMatchObject({
      status: 'VERIFIED',
      phone: PHONE,
      mergedGuestData: false,
      user: { id: USER_ID, phone: PHONE },
    });
    expect(t.users.updateById).toHaveBeenCalledWith(USER_ID, {
      phone: PHONE,
      phoneVerifiedAt: expect.any(Date) as Date,
    });
    expect(t.spent).toEqual([true]);
  });

  it('is a no-op success when the phone is already verified on this account', async () => {
    const t = setup();
    t.users.findByVerifiedPhone.mockResolvedValue(verifiedAccount);

    await expect(t.verify()).resolves.toMatchObject({ status: 'VERIFIED' });
    expect(t.users.updateById).not.toHaveBeenCalled();
  });

  it('asks for consent first, changes nothing and does not spend the token', async () => {
    const t = setup();
    t.users.findByVerifiedPhone.mockResolvedValue(guestUser());

    await expect(t.verify()).resolves.toEqual({
      status: 'CONSENT_REQUIRED',
      phone: PHONE,
      guestData: { orderCount: 2, designCount: 1 },
    });
    expect(t.merges.merge).not.toHaveBeenCalled();
    expect(t.users.updateById).not.toHaveBeenCalled();
    expect(t.spent).toEqual([false]);
  });

  it('takes the same token again for the consent, and refuses it the third time', async () => {
    const t = setup(realProofs());
    t.users.findByVerifiedPhone.mockResolvedValue(guestUser());

    await expect(t.verify()).resolves.toMatchObject({
      status: 'CONSENT_REQUIRED',
    });
    await expect(t.verify(true)).resolves.toMatchObject({
      status: 'VERIFIED',
      mergedGuestData: true,
    });
    await expect(t.verify(true)).rejects.toEqual(
      new UnauthorizedException('PHONE_PROOF_INVALID'),
    );
    expect(t.merges.merge).toHaveBeenCalledTimes(1);
  });

  it('merges on consent, then audits counts only and drops the guest tokens', async () => {
    const t = setup();
    t.users.findByVerifiedPhone.mockResolvedValue(guestUser());

    await expect(t.verify(true)).resolves.toMatchObject({
      status: 'VERIFIED',
      mergedGuestData: true,
    });
    expect(t.merges.merge).toHaveBeenCalledWith({
      guestUserId: GUEST_ID,
      accountUserId: USER_ID,
      phone: PHONE,
    });
    expect(t.audit.record).toHaveBeenCalledWith({
      userId: USER_ID,
      action: SECURITY_AUDIT_ACTION.GUEST_PROFILE_MERGED,
      metadata: Object.fromEntries(
        Object.entries(COUNTS).map(([key, value]) => [key, String(value)]),
      ),
    });
    expect(t.guestAccess.revokeAccessForGuest).toHaveBeenCalledWith(GUEST_ID);
  });

  it('409 PHONE_IN_USE when another account has the phone, also with consent', async () => {
    const t = setup();
    t.users.findByVerifiedPhone.mockResolvedValue(
      accountUser({ id: GUEST_ID, phone: PHONE }),
    );

    await expect(t.verify(true)).rejects.toEqual(
      new ConflictException('PHONE_IN_USE'),
    );
    expect(t.merges.merge).not.toHaveBeenCalled();
  });

  it('409 CUSTOMER_ACCOUNT_REQUIRED when staff would need a merge', async () => {
    const t = setup();
    t.users.findByVerifiedPhone.mockResolvedValue(guestUser());

    await expect(t.verify(true, ['MANAGER'])).rejects.toEqual(
      new ConflictException('CUSTOMER_ACCOUNT_REQUIRED'),
    );
  });

  it('lets staff verify a phone that needs no merge', async () => {
    const t = setup();

    await expect(t.verify(false, ['MANAGER'])).resolves.toMatchObject({
      status: 'VERIFIED',
    });
  });

  it('403 GUEST_PROFILE_LOCKED when the guest row is not active', async () => {
    const t = setup();
    t.users.findByVerifiedPhone.mockResolvedValue(
      guestUser({ status: 'LOCKED' }),
    );

    await expect(t.verify(true)).rejects.toEqual(
      new ForbiddenException('GUEST_PROFILE_LOCKED'),
    );
  });

  it('applies the rules again when a guest takes the phone meanwhile', async () => {
    const t = setup();
    t.users.findByVerifiedPhone
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(guestUser());
    t.users.updateById.mockRejectedValue(
      uniqueViolation('users_phone_verified_uq'),
    );

    await expect(t.verify()).resolves.toMatchObject({
      status: 'CONSENT_REQUIRED',
    });
  });

  it('applies the rules again when the guest changed before the merge', async () => {
    const t = setup();
    t.users.findByVerifiedPhone
      .mockResolvedValueOnce(guestUser())
      .mockResolvedValueOnce(accountUser({ id: GUEST_ID, phone: PHONE }));
    t.merges.merge.mockResolvedValue(null);

    await expect(t.verify(true)).rejects.toEqual(
      new ConflictException('PHONE_IN_USE'),
    );
  });
});
