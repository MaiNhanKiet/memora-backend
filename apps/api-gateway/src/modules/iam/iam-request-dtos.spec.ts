import 'reflect-metadata';
import type { Type } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ConfirmRegistrationRequestDto } from './auth/dto/request/confirm-registration.request.dto';
import { RegisterRequestDto } from './auth/dto/request/register.request.dto';
import { ConfirmGuestVerificationRequestDto } from './guest-identity/dto/request/confirm-guest-verification.request.dto';
import { UpdateMyProfileRequestDto } from './me/dto/request/update-my-profile.request.dto';
import { VerifyMyPhoneRequestDto } from './me/dto/request/verify-my-phone.request.dto';
import { ListUsersQueryDto } from './user-management/dto/request/list-users.query.dto';
import { ProvisionUserRequestDto } from './user-management/dto/request/provision-user.request.dto';
import { ResetUserPasswordRequestDto } from './user-management/dto/request/reset-user-password.request.dto';
import { UpdateUserRequestDto } from './user-management/dto/request/update-user.request.dto';
import { UpdateUserStatusRequestDto } from './user-management/dto/request/update-user-status.request.dto';

/** The same options as the global HTTP pipe. Returns the fields that fail. */
function invalidFields(dto: Type<object>, body: object): string[] {
  return validateSync(plainToInstance(dto, body), {
    whitelist: true,
    forbidNonWhitelisted: true,
  }).map((error) => error.property);
}

describe('IAM request DTOs', () => {
  it('PATCH /me takes fullName only', () => {
    expect(
      invalidFields(UpdateMyProfileRequestDto, { fullName: 'Ada' }),
    ).toEqual([]);
    expect(
      invalidFields(UpdateMyProfileRequestDto, {
        fullName: 'Ada',
        phone: '0912345678',
      }),
    ).toEqual(['phone']);
    expect(invalidFields(UpdateMyProfileRequestDto, {})).toEqual(['fullName']);
    expect(invalidFields(UpdateMyProfileRequestDto, { fullName: ' ' })).toEqual(
      ['fullName'],
    );
  });

  it('register/confirm is keyed by registrationId, not by email', () => {
    expect(
      invalidFields(ConfirmRegistrationRequestDto, {
        registrationId: 'abc',
        otp: '123456',
      }),
    ).toEqual([]);
    expect(
      invalidFields(ConfirmRegistrationRequestDto, {
        email: 'ada@example.test',
        otp: '12345',
      }).sort(),
    ).toEqual(['email', 'otp', 'registrationId']);
  });

  it.each(['0912345678', '84912345678', '+84912345678', undefined, ''])(
    'register accepts the phone %p',
    (phone) => {
      expect(
        invalidFields(RegisterRequestDto, {
          fullName: 'Ada',
          email: 'ada@example.test',
          password: 'CorrectHorse1!',
          confirmPassword: 'CorrectHorse1!',
          phone,
        }),
      ).toEqual([]);
    },
  );

  it('phone routes need the Firebase token and a real boolean consent', () => {
    expect(invalidFields(ConfirmGuestVerificationRequestDto, {})).toEqual([
      'firebaseIdToken',
    ]);
    expect(
      invalidFields(VerifyMyPhoneRequestDto, {
        firebaseIdToken: 'token',
        mergeGuestData: 'true',
      }),
    ).toEqual(['mergeGuestData']);
  });

  it('GET /admin/users reads isStaff as a boolean', () => {
    const query = plainToInstance(ListUsersQueryDto, { isStaff: 'false' });
    expect(query.isStaff).toBe(false);
    expect(
      plainToInstance(ListUsersQueryDto, { isStaff: 'true' }).isStaff,
    ).toBe(true);
    expect(invalidFields(ListUsersQueryDto, { isStaff: 'yes' })).toEqual([
      'isStaff',
    ]);
  });

  it('GET /admin/users filters by a known role only', () => {
    expect(invalidFields(ListUsersQueryDto, { roleCode: 'JEWELER' })).toEqual(
      [],
    );
    expect(invalidFields(ListUsersQueryDto, { roleCode: 'BOSS' })).toEqual([
      'roleCode',
    ]);
  });

  it('an Admin may choose the password, under the rule of registration', () => {
    const staff = {
      email: 'an@example.test',
      fullName: 'An',
      roleCode: 'JEWELER',
    };
    for (const [dto, rest] of [
      [ProvisionUserRequestDto, staff],
      [ResetUserPasswordRequestDto, {}],
    ] as const) {
      expect(invalidFields(dto, rest)).toEqual([]);
      expect(
        invalidFields(dto, { ...rest, password: 'CorrectHorse1!' }),
      ).toEqual([]);
      for (const password of ['', 'Ab1!', 'correcthorse', 12345678]) {
        expect(invalidFields(dto, { ...rest, password })).toEqual(['password']);
      }
    }
  });

  it('PATCH /admin/users/:userId takes name and email, and clears neither', () => {
    expect(
      invalidFields(UpdateUserRequestDto, {
        fullName: 'An',
        email: ' an@example.test ',
      }),
    ).toEqual([]);
    expect(
      invalidFields(UpdateUserRequestDto, {
        fullName: null,
        email: null,
      }).sort(),
    ).toEqual(['email', 'fullName']);
    expect(
      invalidFields(UpdateUserRequestDto, {
        fullName: ' ',
        phone: '0912345678',
        status: 'ACTIVE',
      }).sort(),
    ).toEqual(['fullName', 'phone', 'status']);
  });

  it('refuses the statuses and account types of the old model', () => {
    expect(
      invalidFields(ListUsersQueryDto, {
        status: 'DISABLED',
        accountType: 'FORMER_STAFF',
      }).sort(),
    ).toEqual(['accountType', 'status']);
    expect(
      invalidFields(UpdateUserStatusRequestDto, { status: 'DISABLED' }),
    ).toEqual(['status']);
    expect(
      invalidFields(UpdateUserStatusRequestDto, { status: 'INACTIVE' }),
    ).toEqual([]);
  });
});
