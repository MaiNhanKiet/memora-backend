import { validateIamEnv } from './iam.env';

const ENV = {
  NODE_ENV: 'development',
  IAM_GRPC_HOST: '127.0.0.1',
  IAM_GRPC_PORT: '50051',
  IAM_DATABASE_URL:
    'postgresql://memora:unit-test@127.0.0.1:5432/memora_v3?schema=iam',
  IAM_JWT_SECRET: 'unit-test-jwt-secret-0123456789abcdef',
  IAM_INTERNAL_GRPC_SECRET: 'unit-test-grpc-secret-0123456789abcd',
  IAM_JWT_ISSUER: 'memora-iam',
  IAM_JWT_AUDIENCE: 'memora-api',
  IAM_JWT_ACCESS_TTL_SECONDS: '900',
  IAM_REDIS_HOST: '127.0.0.1',
  IAM_REDIS_PORT: '6379',
  IAM_REDIS_PASSWORD: 'unit-test-redis-password',
  IAM_REFRESH_PEPPER: 'unit-test-refresh-pepper-0123456789ab',
  IAM_REFRESH_IDLE_TTL_SECONDS: '604800',
  IAM_REFRESH_ABSOLUTE_TTL_SECONDS: '2592000',
  IAM_REFRESH_REUSE_GRACE_SECONDS: '10',
  IAM_PURPOSE_TOKEN_PEPPER: 'unit-test-purpose-pepper-0123456789a',
  IAM_EMAIL_ACTION_BASE_URL: 'https://app.example.invalid',
  RESEND_EMAIL_API_KEY: 'unit-test-resend-api-key',
  RESEND_TEMPLATE_VERIFY: 'verify',
  RESEND_TEMPLATE_RESET: 'reset',
  EMAIL_FROM: 'Memora <noreply@example.test>',
  IAM_EMAIL_VERIFICATION_TTL_SECONDS: '300',
  IAM_EMAIL_VERIFICATION_COOLDOWN_SECONDS: '60',
  IAM_PASSWORD_RESET_TTL_SECONDS: '1800',
  IAM_PASSWORD_RESET_COOLDOWN_SECONDS: '60',
  IAM_EMAIL_RATE_LIMIT_MAX: '5',
  IAM_EMAIL_RATE_LIMIT_WINDOW_SECONDS: '3600',
};
const EMULATOR = { FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099' };

describe('validateIamEnv: Firebase phone verification', () => {
  it('boots without FIREBASE_PROJECT_ID', () => {
    expect(validateIamEnv(ENV).FIREBASE_PROJECT_ID).toBeUndefined();
    expect(
      validateIamEnv({ ...ENV, FIREBASE_PROJECT_ID: '' }).FIREBASE_PROJECT_ID,
    ).toBeUndefined();
  });

  it('reads the project id', () => {
    expect(
      validateIamEnv({ ...ENV, FIREBASE_PROJECT_ID: 'memora-test' })
        .FIREBASE_PROJECT_ID,
    ).toBe('memora-test');
  });

  it('allows the Auth emulator in development only', () => {
    expect(() => validateIamEnv({ ...ENV, ...EMULATOR })).not.toThrow();
    expect(() =>
      validateIamEnv({ ...ENV, ...EMULATOR, NODE_ENV: 'production' }),
    ).toThrow('FIREBASE_AUTH_EMULATOR_HOST must not be set in production');
    expect(() =>
      validateIamEnv({
        ...ENV,
        NODE_ENV: 'production',
        FIREBASE_AUTH_EMULATOR_HOST: '',
      }),
    ).not.toThrow();
  });
});
