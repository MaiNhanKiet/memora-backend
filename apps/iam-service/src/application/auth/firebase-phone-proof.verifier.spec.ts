import { UnauthorizedException, type ArgumentsHost } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { GrpcExceptionFilter } from '@app/common';
import { status as GrpcStatus } from '@grpc/grpc-js';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { firstValueFrom } from 'rxjs';
import {
  FirebasePhoneProofVerifier,
  toPhoneProof,
} from './firebase-phone-proof.verifier';

const NOW = 1_800_000_000;

function claims(patch: Record<string, unknown> = {}): DecodedIdToken {
  return {
    uid: 'firebase-user',
    auth_time: NOW - 30,
    iat: NOW - 30,
    phone_number: '+84912345678',
    firebase: { identities: {}, sign_in_provider: 'phone' },
    ...patch,
  } as unknown as DecodedIdToken;
}

describe('toPhoneProof', () => {
  it('returns the normalized phone and an id without the phone in it', () => {
    const proof = toPhoneProof(claims(), NOW);

    expect(proof.phone).toBe('+84912345678');
    expect(proof.proofId).toMatch(/^[0-9a-f]{64}$/);
  });

  it('accepts a sign-in that is exactly 10 minutes old and refuses an older one', () => {
    expect(() =>
      toPhoneProof(claims({ auth_time: NOW - 600 }), NOW),
    ).not.toThrow();
    expect(() => toPhoneProof(claims({ auth_time: NOW - 601 }), NOW)).toThrow(
      new UnauthorizedException('PHONE_PROOF_INVALID'),
    );
  });

  it.each([
    ['another provider', { firebase: { sign_in_provider: 'password' } }],
    ['no firebase claim', { firebase: undefined }],
    ['no phone number', { phone_number: undefined }],
    ['a phone that is not a phone', { phone_number: 'abc' }],
    ['no auth_time', { auth_time: undefined }],
    ['an auth_time in the future', { auth_time: NOW + 3600 }],
  ])('refuses %s', (_case, patch) => {
    expect(() => toPhoneProof(claims(patch), NOW)).toThrow(
      new UnauthorizedException('PHONE_PROOF_INVALID'),
    );
  });

  it('gives the same id to the same sign-in and another id to a new one', () => {
    const first = toPhoneProof(claims(), NOW).proofId;

    expect(toPhoneProof(claims(), NOW + 5).proofId).toBe(first);
    expect(
      toPhoneProof(claims({ auth_time: NOW - 10, iat: NOW - 10 }), NOW).proofId,
    ).not.toBe(first);
  });
});

describe('FirebasePhoneProofVerifier', () => {
  function verifier(projectId: string | undefined) {
    return new FirebasePhoneProofVerifier({
      get: () => projectId,
    } as unknown as ConfigService);
  }

  it('sends UNAVAILABLE with the stable code without FIREBASE_PROJECT_ID', async () => {
    const error: unknown = await verifier(undefined)
      .verify('token')
      .catch((reason: unknown) => reason);

    // Through the global filter, which hides the message of an HTTP 5xx.
    await expect(
      firstValueFrom(
        new GrpcExceptionFilter().catch(error, {} as ArgumentsHost),
      ),
    ).rejects.toEqual({
      code: GrpcStatus.UNAVAILABLE,
      message: 'PHONE_VERIFICATION_UNAVAILABLE',
    });
  });

  it('answers 401 for a token Firebase refuses', async () => {
    const configured = verifier('memora-unit-test');
    try {
      await expect(configured.verify('not-a-jwt')).rejects.toEqual(
        new UnauthorizedException('PHONE_PROOF_INVALID'),
      );
    } finally {
      await configured.onModuleDestroy();
    }
  });
});
