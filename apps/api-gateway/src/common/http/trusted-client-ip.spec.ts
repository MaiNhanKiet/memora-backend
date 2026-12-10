import { validateApiGatewayEnv } from '@app/config';
import { GatewayThrottlerGuard } from '../guards/gateway-throttler.guard';
import {
  TRUSTED_CLIENT_IP_HEADER,
  TRUSTED_CLIENT_IP_SIG_HEADER,
  TRUSTED_CLIENT_IP_TS_HEADER,
  clientIpOf,
  createTrustedClientIpMiddleware,
  signTrustedClientIp,
  verifyTrustedClientIp,
} from './trusted-client-ip';

const SECRET = 'a'.repeat(40);
const NOW_MS = Date.UTC(2026, 11, 10, 12, 0, 0);
const NOW_S = NOW_MS / 1000;

function signed(ip: string, ts = NOW_S, secret = SECRET) {
  return {
    [TRUSTED_CLIENT_IP_HEADER]: ip,
    [TRUSTED_CLIENT_IP_TS_HEADER]: String(ts),
    [TRUSTED_CLIENT_IP_SIG_HEADER]: signTrustedClientIp(secret, ip, ts),
  };
}

describe('trusted client IP (FE review 10/12 item 10)', () => {
  it('accepts a correctly signed, fresh IPv4 or IPv6 browser IP', () => {
    expect(verifyTrustedClientIp(signed('203.0.113.7'), SECRET, NOW_MS)).toBe(
      '203.0.113.7',
    );
    expect(verifyTrustedClientIp(signed('2001:db8::1'), SECRET, NOW_MS)).toBe(
      '2001:db8::1',
    );
  });

  it.each([
    ['no secret configured', signed('203.0.113.7'), undefined],
    ['wrong secret', signed('203.0.113.7', NOW_S, 'b'.repeat(40)), SECRET],
    [
      'tampered IP',
      { ...signed('203.0.113.7'), [TRUSTED_CLIENT_IP_HEADER]: '198.51.100.9' },
      SECRET,
    ],
    ['stale timestamp', signed('203.0.113.7', NOW_S - 301), SECRET],
    ['future timestamp', signed('203.0.113.7', NOW_S + 301), SECRET],
    ['not an IP', signed('not-an-ip'), SECRET],
    [
      'missing signature',
      { [TRUSTED_CLIENT_IP_HEADER]: '203.0.113.7' },
      SECRET,
    ],
    [
      'array header',
      { ...signed('203.0.113.7'), [TRUSTED_CLIENT_IP_HEADER]: ['203.0.113.7'] },
      SECRET,
    ],
  ])('ignores the forwarded IP when %s', (_label, headers, secret) => {
    expect(verifyTrustedClientIp(headers, secret, NOW_MS)).toBeUndefined();
  });

  it('middleware marks the request only for a valid signature; clientIpOf falls back to req.ip', () => {
    jest.useFakeTimers().setSystemTime(NOW_MS);
    try {
      const middleware = createTrustedClientIpMiddleware(SECRET);
      const valid: Record<string, unknown> & {
        headers: Record<string, string>;
      } = { headers: signed('203.0.113.7'), ip: '10.0.0.5' };
      const forged: Record<string, unknown> & {
        headers: Record<string, string>;
      } = {
        headers: {
          ...signed('203.0.113.7'),
          [TRUSTED_CLIENT_IP_SIG_HEADER]: '0'.repeat(64),
        },
        ip: '10.0.0.5',
      };
      const next = jest.fn();
      middleware(valid, {}, next);
      middleware(forged, {}, next);
      expect(next).toHaveBeenCalledTimes(2);
      expect(clientIpOf(valid)).toBe('203.0.113.7');
      expect(clientIpOf(forged)).toBe('10.0.0.5');
    } finally {
      jest.useRealTimers();
    }
  });

  it('throttler tracks the trusted IP, so customers behind one server get separate limits', async () => {
    const guard = Object.create(
      GatewayThrottlerGuard.prototype,
    ) as GatewayThrottlerGuard & {
      getTracker(req: Record<string, unknown>): Promise<string>;
    };
    await expect(
      guard.getTracker({
        ip: '10.0.0.5',
        memoraTrustedClientIp: '203.0.113.7',
      }),
    ).resolves.toBe('203.0.113.7');
    await expect(guard.getTracker({ ip: '10.0.0.5' })).resolves.toBe(
      '10.0.0.5',
    );
    await expect(guard.getTracker({})).resolves.toBe('unknown');
  });

  it('env: optional, but at least 32 characters when set', () => {
    const base = {
      NODE_ENV: 'test',
      API_GATEWAY_PORT: '3000',
      IAM_GRPC_URL: 'localhost:50051',
      IAM_INTERNAL_GRPC_SECRET: 'x'.repeat(40),
    };
    expect(
      validateApiGatewayEnv(base).TRUSTED_CLIENT_IP_SECRET,
    ).toBeUndefined();
    expect(
      validateApiGatewayEnv({ ...base, TRUSTED_CLIENT_IP_SECRET: SECRET })
        .TRUSTED_CLIENT_IP_SECRET,
    ).toBe(SECRET);
    expect(() =>
      validateApiGatewayEnv({ ...base, TRUSTED_CLIENT_IP_SECRET: 'short' }),
    ).toThrow('TRUSTED_CLIENT_IP_SECRET');
  });
});
