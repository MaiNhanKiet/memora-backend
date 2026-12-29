import {
  BadRequestException,
  ConflictException,
  HttpException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import {
  GUEST_ID,
  ROLE_ID,
  accountUser,
  guestUser,
} from '../../../test/user.fixture';
import { uniqueViolation } from '../../../test/unique-violation.fixture';
import type {
  PendingRegistration,
  RedisPendingRegistrationStore,
} from '../../persistence/redis/pending-registration.store';
import type { RedisPurposeTokenStore } from '../../persistence/redis/purpose-token.store';
import type { RoleRepository } from '../../repositories/role.repository';
import type { UserRepository } from '../../repositories/user.repository';
import type { GuestAccessService } from '../users/guest-access.service';
import type { EmailSender } from './email-sender';
import type { PasswordHasher } from './password-hasher';
import { RegistrationService } from './registration.service';
import type { SecurityAuditService } from './security-audit.service';

const PASSWORD = 'CorrectHorse1!';
const FORM = {
  fullName: ' Ada ',
  email: 'Ada@Example.test',
  password: PASSWORD,
};
const CONFIG: Record<string, unknown> = {
  'iam.purposeTokenPepper': 'p'.repeat(32),
  'iam.emailVerificationTtlSeconds': 300,
  'iam.emailVerificationCooldownSeconds': 60,
  'iam.emailRateLimitMax': 5,
  'iam.emailRateLimitWindowSeconds': 3600,
};

/** In-memory copy of the Redis rules; the Lua scripts run in the integration proof. */
class FakePendingStore {
  readonly records = new Map<
    string,
    { registration: PendingRegistration; codeHash: string; attempts: number }
  >();

  save(id: string, registration: PendingRegistration, codeHash: string) {
    this.records.set(id, { registration, codeHash, attempts: 0 });
    return Promise.resolve();
  }
  findEmail(id: string) {
    return Promise.resolve(this.records.get(id)?.registration.email ?? null);
  }
  replaceCode(id: string, codeHash: string) {
    const record = this.records.get(id);
    if (record !== undefined) record.codeHash = codeHash;
    return Promise.resolve(record !== undefined);
  }
  consume(id: string, codeHash: string) {
    const record = this.records.get(id);
    if (record === undefined) return Promise.resolve(null);
    if (record.codeHash === codeHash) {
      this.records.delete(id);
      return Promise.resolve(record.registration);
    }
    record.attempts += 1;
    if (record.attempts >= 5) this.records.delete(id);
    return Promise.resolve(null);
  }
  discard(id: string) {
    this.records.delete(id);
    return Promise.resolve();
  }
}

function setup() {
  const codes: string[] = [];
  const users = {
    findByVerifiedEmail: jest.fn().mockResolvedValue(null),
    createAccount: jest.fn().mockResolvedValue(accountUser()),
    upgradeGuest: jest.fn().mockResolvedValue(accountUser({ id: GUEST_ID })),
  };
  const roles = { findByCode: jest.fn().mockResolvedValue({ id: ROLE_ID }) };
  const pending = new FakePendingStore();
  const limits = {
    incrementRate: jest.fn().mockResolvedValue(1),
    acquireCooldown: jest.fn().mockResolvedValue(true),
  };
  const guestAccess = {
    validateAccessToken: jest.fn().mockResolvedValue({ guestUserId: GUEST_ID }),
    revokeAccessForGuest: jest.fn().mockResolvedValue(undefined),
  };
  const audit = { record: jest.fn() };
  const emailSender = {
    send: jest.fn((email: { code?: string }) => {
      codes.push(email.code ?? '');
      return Promise.resolve();
    }),
  };
  const service = new RegistrationService(
    users as unknown as UserRepository,
    roles as unknown as RoleRepository,
    {
      hash: (value: string) => Promise.resolve(`hash:${value.length}`),
    } as unknown as PasswordHasher,
    pending as unknown as RedisPendingRegistrationStore,
    limits as unknown as RedisPurposeTokenStore,
    guestAccess as unknown as GuestAccessService,
    audit as unknown as SecurityAuditService,
    emailSender as unknown as EmailSender,
    { getOrThrow: (key: string) => CONFIG[key] } as unknown as ConfigService,
  );
  return {
    service,
    users,
    roles,
    pending,
    limits,
    guestAccess,
    audit,
    emailSender,
    codes,
  };
}

const codeInvalid = new BadRequestException('REGISTRATION_CODE_INVALID');

function otherCode(code: string): string {
  return code === '000000' ? '000001' : '000000';
}

describe('RegistrationService.register', () => {
  it('writes no user and keeps only hashes of the id, the code and the password', async () => {
    const t = setup();

    const challenge = await t.service.register({
      ...FORM,
      phone: '0912345678',
    });

    expect(challenge.expiresInSeconds).toBe(300);
    expect(t.users.createAccount).not.toHaveBeenCalled();
    const [[key, record]] = [...t.pending.records];
    expect(key).not.toContain(challenge.registrationId);
    expect(record.registration).toEqual({
      email: 'ada@example.test',
      fullName: 'Ada',
      passwordHash: 'hash:14',
      phone: '+84912345678',
    });
    expect(JSON.stringify(record)).not.toContain(PASSWORD);
    expect(record.codeHash).not.toContain(t.codes[0]);
    expect(t.emailSender.send).toHaveBeenCalledWith({
      to: 'ada@example.test',
      template: 'email-verification',
      code: t.codes[0],
    });
  });

  it('409 EMAIL_ALREADY_REGISTERED before anything is stored or sent', async () => {
    const t = setup();
    t.users.findByVerifiedEmail.mockResolvedValue(accountUser());

    await expect(t.service.register(FORM)).rejects.toEqual(
      new ConflictException('EMAIL_ALREADY_REGISTERED'),
    );
    expect(t.pending.records.size).toBe(0);
    expect(t.codes).toHaveLength(0);
  });

  it('binds a valid guest token and ignores the typed phone', async () => {
    const t = setup();

    await t.service.register({
      ...FORM,
      phone: 'not a phone',
      guestAccessToken: 'ga_token',
    });

    const [record] = [...t.pending.records.values()];
    expect(record.registration.guestUserId).toBe(GUEST_ID);
    expect(record.registration).not.toHaveProperty('phone');
  });

  it('401 GUEST_ACCESS_INVALID for an invalid guest token, even an empty one', async () => {
    const t = setup();
    t.guestAccess.validateAccessToken.mockRejectedValue(
      new UnauthorizedException('Invalid guest credential'),
    );

    await expect(
      t.service.register({ ...FORM, guestAccessToken: '' }),
    ).rejects.toEqual(new UnauthorizedException('GUEST_ACCESS_INVALID'));
    expect(t.pending.records.size).toBe(0);
  });

  it('does not call a store failure an invalid guest token', async () => {
    const t = setup();
    const down = new ServiceUnavailableException('Session store unavailable');
    t.guestAccess.validateAccessToken.mockRejectedValue(down);

    await expect(
      t.service.register({ ...FORM, guestAccessToken: 'ga_token' }),
    ).rejects.toBe(down);
  });

  it.each([
    ['the hourly limit', { incrementRate: 6, acquireCooldown: true }],
    ['the cooldown', { incrementRate: 1, acquireCooldown: false }],
  ])('429 over %s', async (_case, answers) => {
    const t = setup();
    t.limits.incrementRate.mockResolvedValue(answers.incrementRate);
    t.limits.acquireCooldown.mockResolvedValue(answers.acquireCooldown);

    const error: unknown = await t.service
      .register(FORM)
      .catch((e: unknown) => e);

    expect((error as HttpException).getStatus()).toBe(429);
    expect(t.codes).toHaveLength(0);
  });

  it('drops the pending registration when the email cannot be sent', async () => {
    const t = setup();
    t.emailSender.send.mockRejectedValue(new Error('provider down'));

    await expect(t.service.register(FORM)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(t.pending.records.size).toBe(0);
  });

  it('503 when the CUSTOMER role is not seeded', async () => {
    const t = setup();
    t.roles.findByCode.mockResolvedValue(null);

    await expect(t.service.register(FORM)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});

describe('RegistrationService.confirm', () => {
  it('creates the account with the CUSTOMER role, once', async () => {
    const t = setup();
    const { registrationId } = await t.service.register(FORM);

    await t.service.confirm(registrationId, t.codes[0]);

    expect(t.users.createAccount).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'ada@example.test',
        fullName: 'Ada',
        passwordHash: 'hash:14',
      }),
      ROLE_ID,
    );
    await expect(t.service.confirm(registrationId, t.codes[0])).rejects.toEqual(
      codeInvalid,
    );
    expect(t.users.createAccount).toHaveBeenCalledTimes(1);
  });

  it('upgrades the bound guest row and then clears its guest tokens', async () => {
    const t = setup();
    const { registrationId } = await t.service.register({
      ...FORM,
      guestAccessToken: 'ga_token',
    });

    const user = await t.service.confirm(registrationId, t.codes[0]);

    expect(user.id).toBe(GUEST_ID);
    expect(t.users.createAccount).not.toHaveBeenCalled();
    expect(t.users.upgradeGuest).toHaveBeenCalledWith(
      GUEST_ID,
      expect.objectContaining({ email: 'ada@example.test' }),
      ROLE_ID,
      undefined,
    );
    expect(t.guestAccess.revokeAccessForGuest).toHaveBeenCalledWith(GUEST_ID);
  });

  it('upgrades the guest who proved the address, also when that happened just now', async () => {
    const t = setup();
    const { registrationId } = await t.service.register(FORM);
    t.users.createAccount.mockRejectedValue(
      uniqueViolation('users_email_verified_uq'),
    );
    t.users.findByVerifiedEmail
      .mockResolvedValueOnce(null)
      .mockResolvedValue(guestUser());

    const user = await t.service.confirm(registrationId, t.codes[0]);

    expect(user.id).toBe(GUEST_ID);
    expect(t.guestAccess.revokeAccessForGuest).toHaveBeenCalledWith(GUEST_ID);
  });

  it('merges the guest of the address into the guest of the access', async () => {
    const t = setup();
    const emailGuest = guestUser({ id: ROLE_ID });
    t.users.findByVerifiedEmail.mockResolvedValue(emailGuest);
    const { registrationId } = await t.service.register({
      ...FORM,
      guestAccessToken: 'ga_token',
    });

    await t.service.confirm(registrationId, t.codes[0]);

    expect(t.users.upgradeGuest).toHaveBeenCalledWith(
      GUEST_ID,
      expect.anything(),
      ROLE_ID,
      emailGuest.id,
    );
    expect(t.guestAccess.revokeAccessForGuest).toHaveBeenCalledTimes(2);
  });

  it('409 GUEST_PROFILE_CHANGED when the row is no longer an active guest', async () => {
    const t = setup();
    t.users.upgradeGuest.mockResolvedValue(null);
    const { registrationId } = await t.service.register({
      ...FORM,
      guestAccessToken: 'ga_token',
    });

    await expect(t.service.confirm(registrationId, t.codes[0])).rejects.toEqual(
      new ConflictException('GUEST_PROFILE_CHANGED'),
    );
    expect(t.audit.record).not.toHaveBeenCalled();
  });

  it('409 EMAIL_ALREADY_REGISTERED when another registration won the email', async () => {
    const t = setup();
    t.users.createAccount.mockRejectedValue(
      uniqueViolation('users_email_verified_uq'),
    );
    const { registrationId } = await t.service.register(FORM);

    await expect(t.service.confirm(registrationId, t.codes[0])).rejects.toEqual(
      new ConflictException('EMAIL_ALREADY_REGISTERED'),
    );
  });

  it('5 wrong codes delete the registration, so the right code fails too', async () => {
    const t = setup();
    const { registrationId } = await t.service.register(FORM);
    const wrong = otherCode(t.codes[0]);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await expect(t.service.confirm(registrationId, wrong)).rejects.toEqual(
        codeInvalid,
      );
    }

    await expect(t.service.confirm(registrationId, t.codes[0])).rejects.toEqual(
      codeInvalid,
    );
  });

  it('answers a malformed id like an unknown one', async () => {
    const t = setup();

    await expect(t.service.confirm('short', '123456')).rejects.toEqual(
      codeInvalid,
    );
    await expect(t.service.confirm('A'.repeat(43), '123456')).rejects.toEqual(
      codeInvalid,
    );
  });

  it('does not let a second registration of the same email replace the password', async () => {
    const t = setup();
    const owner = await t.service.register(FORM);
    const attacker = await t.service.register({
      ...FORM,
      password: 'AttackerPassword1!',
    });

    // The inbox owner holds only their own registrationId.
    await expect(
      t.service.confirm(owner.registrationId, t.codes[1]),
    ).rejects.toEqual(codeInvalid);
    await t.service.confirm(owner.registrationId, t.codes[0]);

    expect(attacker.registrationId).not.toBe(owner.registrationId);
    expect(t.users.createAccount).toHaveBeenCalledWith(
      expect.objectContaining({ passwordHash: 'hash:14' }),
      ROLE_ID,
    );
  });
});

describe('RegistrationService.resend', () => {
  it('sends a new code and the old one stops working', async () => {
    const t = setup();
    const { registrationId } = await t.service.register(FORM);

    await expect(t.service.resend(registrationId)).resolves.toEqual({
      expiresInSeconds: 300,
    });

    const [first, second] = t.codes;
    if (first !== second) {
      await expect(t.service.confirm(registrationId, first)).rejects.toEqual(
        codeInvalid,
      );
    }
    await expect(
      t.service.confirm(registrationId, second),
    ).resolves.toBeDefined();
  });

  it('400 for an unknown id, without touching the send limits', async () => {
    const t = setup();

    await expect(t.service.resend('A'.repeat(43))).rejects.toEqual(codeInvalid);
    expect(t.limits.incrementRate).not.toHaveBeenCalled();
  });

  it('shares the cooldown with register', async () => {
    const t = setup();
    const { registrationId } = await t.service.register(FORM);
    t.limits.acquireCooldown.mockResolvedValue(false);

    const error: unknown = await t.service
      .resend(registrationId)
      .catch((e: unknown) => e);

    expect((error as HttpException).getStatus()).toBe(429);
    expect(t.codes).toHaveLength(1);
  });
});
