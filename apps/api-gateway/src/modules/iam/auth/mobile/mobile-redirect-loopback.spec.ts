import { validateApiGatewayEnv } from '@app/config';
import {
  isAllowedMobileRedirectUri,
  mobileRedirectUrl,
} from './google-mobile-links';

const base = {
  NODE_ENV: 'test',
  API_GATEWAY_PORT: '3000',
  IAM_GRPC_URL: 'localhost:50051',
  IAM_INTERNAL_GRPC_SECRET: 'x'.repeat(40),
};

const uris = (value: string, allow?: string) =>
  validateApiGatewayEnv({
    ...base,
    MOBILE_REDIRECT_URIS: value,
    ...(allow === undefined
      ? {}
      : { MOBILE_REDIRECT_ALLOW_LOOPBACK_HTTP: allow }),
  });

describe('MOBILE_REDIRECT_ALLOW_LOOPBACK_HTTP', () => {
  it('defaults to false and still rejects any http entry', () => {
    expect(uris('memora://auth').MOBILE_REDIRECT_ALLOW_LOOPBACK_HTTP).toBe(
      false,
    );
    expect(() => uris('memora://auth,http://localhost:5176')).toThrow(
      'MOBILE_REDIRECT_URIS',
    );
    expect(() => uris('http://localhost:5176', 'false')).toThrow(
      'MOBILE_REDIRECT_URIS',
    );
  });

  it('accepts only loopback http entries when enabled', () => {
    expect(
      uris(
        'memora://auth,http://localhost:5176/auth/mobile,http://127.0.0.1:5176/*',
        'true',
      ).MOBILE_REDIRECT_URIS,
    ).toEqual([
      'memora://auth',
      'http://localhost:5176/auth/mobile',
      'http://127.0.0.1:5176/*',
    ]);
    for (const bad of [
      'http://memora.style/auth',
      'http://localhost.evil.com/auth',
      'http://localhost:5176/auth?x=1',
      'http://localhost:5176/auth#x',
      'http://user@localhost:5176/auth',
      'http://localhost:5176*',
      'http://localhost:5176/a@evil.com',
      'javascript://localhost',
    ]) {
      expect(() => uris(bad, 'true')).toThrow('MOBILE_REDIRECT_URIS');
    }
  });

  it('rejects a non-boolean flag', () => {
    expect(() => uris('memora://auth', 'yes-please')).toThrow(
      'MOBILE_REDIRECT_ALLOW_LOOPBACK_HTTP must be true or false',
    );
  });

  it('matches and builds the loopback redirect at runtime', () => {
    const allowlist = ['http://localhost:5176/auth/mobile'];
    expect(
      isAllowedMobileRedirectUri(
        'http://localhost:5176/auth/mobile',
        allowlist,
      ),
    ).toBe(true);
    expect(
      isAllowedMobileRedirectUri(
        'http://localhost:5177/auth/mobile',
        allowlist,
      ),
    ).toBe(false);
    expect(
      mobileRedirectUrl('http://localhost:5176/auth/mobile', 'attempt123', {
        code: 'abc',
      }),
    ).toBe('http://localhost:5176/auth/mobile/attempt123?code=abc');
  });
});
