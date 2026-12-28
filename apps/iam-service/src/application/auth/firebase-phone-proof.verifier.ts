import { createHash } from 'node:crypto';
import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { normalizePhone } from './identity-input';
import {
  PHONE_PROOF_MAX_AGE_SECONDS,
  phoneProofInvalid,
  phoneVerificationUnavailable,
  type PhoneProof,
  type PhoneProofVerifier,
} from './phone-proof.verifier';

const FIREBASE_APP_NAME = 'memora-iam-phone-proof';
/** Clock difference allowed between Firebase and this host. */
const CLOCK_SKEW_SECONDS = 60;

/**
 * Verifies a Firebase ID token of a phone sign-in. Firebase sends the SMS to the client;
 * IAM only checks the signed result, which needs the project id and no service account.
 * With FIREBASE_AUTH_EMULATOR_HOST (never in production, see `validateIamEnv`) the SDK
 * accepts the unsigned tokens of the Firebase Auth emulator.
 */
@Injectable()
export class FirebasePhoneProofVerifier
  implements PhoneProofVerifier, OnModuleDestroy
{
  private readonly logger = new Logger(FirebasePhoneProofVerifier.name);
  private readonly app: App | undefined;

  constructor(configService: ConfigService) {
    const projectId = configService.get<string | undefined>(
      'iam.firebaseProjectId',
    );
    this.app =
      projectId === undefined
        ? undefined
        : initializeApp({ projectId }, FIREBASE_APP_NAME);
  }

  async onModuleDestroy(): Promise<void> {
    if (this.app !== undefined) {
      await deleteApp(this.app);
    }
  }

  async verify(idToken: string): Promise<PhoneProof> {
    if (this.app === undefined) {
      throw phoneVerificationUnavailable();
    }
    let claims: DecodedIdToken;
    try {
      claims = await getAuth(this.app).verifyIdToken(idToken);
    } catch (error) {
      if (isFirebaseUnreachable(error)) {
        this.logger.error('Firebase ID token could not be checked');
        throw phoneVerificationUnavailable();
      }
      throw phoneProofInvalid();
    }
    return toPhoneProof(claims, Math.floor(Date.now() / 1000));
  }
}

export function toPhoneProof(
  claims: DecodedIdToken,
  nowSeconds: number,
): PhoneProof {
  const age = nowSeconds - claims.auth_time;
  if (
    claims.firebase?.sign_in_provider !== 'phone' ||
    typeof claims.phone_number !== 'string' ||
    // Written so that a missing auth_time (NaN) is refused.
    !(age <= PHONE_PROOF_MAX_AGE_SECONDS && age >= -CLOCK_SKEW_SECONDS)
  ) {
    throw phoneProofInvalid();
  }
  let phone: string;
  try {
    phone = normalizePhone(claims.phone_number);
  } catch {
    throw phoneProofInvalid();
  }
  // Firebase ID tokens have no jti. The token text is no identity either: the last base64url
  // character of a signature can change without changing the signature.
  const proofId = createHash('sha256')
    .update(`${claims.uid}|${claims.auth_time}|${claims.iat}`)
    .digest('hex');
  return { proofId, phone };
}

/** Key download or emulator trouble says nothing about the token. */
function isFirebaseUnreachable(error: unknown): boolean {
  const { code, message } = error as { code?: unknown; message?: unknown };
  return (
    (typeof code === 'string' &&
      (code.startsWith('app/') || code === 'auth/internal-error')) ||
    (typeof message === 'string' && message.startsWith('Error fetching '))
  );
}
