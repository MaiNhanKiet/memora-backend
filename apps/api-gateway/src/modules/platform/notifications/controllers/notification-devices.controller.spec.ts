import { randomUUID } from 'node:crypto';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { AUTH_METADATA } from '@app/common';
import type { GatewayAuthenticatedPrincipal } from '../../../iam/auth/gateway-principal';
import type { NotificationGrpcClient } from '../../clients/notification-grpc.client';
import {
  PushInstallationParamDto,
  RegisterPushDeviceDto,
} from '../dto/notification.dto';
import { NotificationDevicesController } from './notification-devices.controller';

function principal(customerIdentityId?: string): GatewayAuthenticatedPrincipal {
  const userId = randomUUID();
  return {
    userId,
    accessCredential: 'token-' + userId,
    emailVerified: true,
    tokenId: randomUUID(),
    ...(customerIdentityId !== undefined && { customerIdentityId }),
  };
}

async function errorsOf<T extends object>(
  type: new () => T,
  body: Record<string, unknown>,
): Promise<string[]> {
  const errors = await validate(plainToInstance(type, body), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return errors.map((error) => error.property);
}

const VALID_BODY = {
  installationId: 'cK1v9Xz3QkW2mN8pR4sT6u',
  fcmToken: 'dGVzdC10b2tlbg:APA91bH-example_token-value',
  platform: 'ANDROID',
};

describe('NotificationDevicesController', () => {
  it('is open to any authenticated user without being public', () => {
    const target = NotificationDevicesController;
    const handlers = Object.getOwnPropertyNames(target.prototype)
      .filter((name) => name !== 'constructor')
      .map(
        (name) =>
          (target.prototype as unknown as Record<string, unknown>)[name],
      );
    expect(handlers).toHaveLength(2);
    for (const metadataTarget of [target, ...handlers] as object[]) {
      expect(
        Reflect.getMetadata(AUTH_METADATA.PUBLIC, metadataTarget),
      ).toBeUndefined();
      expect(
        Reflect.getMetadata(AUTH_METADATA.PERMISSIONS, metadataTarget),
      ).toBeUndefined();
      expect(
        Reflect.getMetadata(AUTH_METADATA.ALLOW_GUEST, metadataTarget),
      ).toBeUndefined();
    }
  });

  it('sends the verified actor, never an owner from the request', async () => {
    const registerDevice = jest.fn().mockResolvedValue({
      installationId: VALID_BODY.installationId,
      platform: 'ANDROID',
      registeredAt: '2026-12-11T00:00:00.000Z',
    });
    const unregisterDevice = jest
      .fn()
      .mockResolvedValue({ installationId: VALID_BODY.installationId });
    const controller = new NotificationDevicesController({
      registerDevice,
      unregisterDevice,
    } as unknown as NotificationGrpcClient);
    const customer = principal(randomUUID());

    await controller.register(customer, {
      ...VALID_BODY,
      platform: 'ANDROID',
      appVersion: '1.4.2 (142)',
    });
    expect(registerDevice).toHaveBeenCalledWith({
      actor: {
        userId: customer.userId,
        customerIdentityId: customer.customerIdentityId,
      },
      installationId: VALID_BODY.installationId,
      fcmToken: VALID_BODY.fcmToken,
      platform: 'ANDROID',
      appVersion: '1.4.2 (142)',
    });

    await expect(
      controller.unregister(customer, {
        installationId: VALID_BODY.installationId,
      }),
    ).resolves.toBeUndefined();
    expect(unregisterDevice).toHaveBeenCalledWith({
      actor: {
        userId: customer.userId,
        customerIdentityId: customer.customerIdentityId,
      },
      installationId: VALID_BODY.installationId,
    });
  });

  it('validates the registration body and the installation id path parameter', async () => {
    await expect(errorsOf(RegisterPushDeviceDto, VALID_BODY)).resolves.toEqual(
      [],
    );
    await expect(
      errorsOf(RegisterPushDeviceDto, { ...VALID_BODY, appVersion: '2.0.1' }),
    ).resolves.toEqual([]);
    for (const [body, property] of [
      [{ ...VALID_BODY, platform: 'WEB' }, 'platform'],
      [{ ...VALID_BODY, installationId: 'short' }, 'installationId'],
      [{ ...VALID_BODY, fcmToken: 'token with spaces in it ok?' }, 'fcmToken'],
      [{ ...VALID_BODY, appVersion: 'v'.repeat(41) }, 'appVersion'],
      [{ ...VALID_BODY, appVersion: 'bad\u0007' }, 'appVersion'],
      [{ ...VALID_BODY, userId: randomUUID() }, 'userId'],
    ] as const) {
      await expect(errorsOf(RegisterPushDeviceDto, body)).resolves.toContain(
        property,
      );
    }
    await expect(
      errorsOf(PushInstallationParamDto, { installationId: 'install-0001' }),
    ).resolves.toEqual([]);
    await expect(
      errorsOf(PushInstallationParamDto, { installationId: '../etc' }),
    ).resolves.toEqual(['installationId']);
  });
});
