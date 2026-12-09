import { ConflictException, HttpException } from '@nestjs/common';
import {
  auditActorOf,
  buildGatewayAuditJob,
  describeFailure,
  entityIdOf,
  entityTypeOf,
  isExcludedRoute,
  joinRouteTemplate,
  type GatewayAuditInput,
} from './gateway-audit-event';

const USER = '11111111-1111-4111-8111-111111111111';
const IDENTITY = '22222222-2222-4222-8222-222222222222';
const ORDER = '33333333-3333-4333-8333-333333333333';
const SESSION = '44444444-4444-4444-8444-444444444444';

function input(overrides: Partial<GatewayAuditInput> = {}): GatewayAuditInput {
  return {
    auditId: '55555555-5555-4555-8555-555555555555',
    occurredAt: new Date('2026-12-10T08:00:00.000Z'),
    method: 'POST',
    routeTemplate: '/admin/orders/:orderId/cancel',
    params: { orderId: ORDER },
    actor: { type: 'USER', userId: USER },
    httpStatus: 201,
    durationMs: 12,
    requestId: 'req-1',
    ip: '203.0.113.10',
    userAgent: 'jest-agent',
    body: { reason: 'customer request' },
    contentType: 'application/json',
    ...overrides,
  };
}

describe('gateway audit event', () => {
  it('joins controller and handler paths into the route template', () => {
    expect(joinRouteTemplate('admin/orders', ':orderId/cancel')).toBe(
      '/admin/orders/:orderId/cancel',
    );
    expect(joinRouteTemplate('/', '/')).toBe('/');
    expect(
      joinRouteTemplate(['memory'], 'access/:accessSessionId/unlock'),
    ).toBe('/memory/access/:accessSessionId/unlock');
  });

  it('excludes /auth/*, the PayOS webhook and health only', () => {
    expect(isExcludedRoute('/auth/login')).toBe(true);
    expect(isExcludedRoute('/auth/google/mobile/exchange')).toBe(true);
    expect(isExcludedRoute('/payments/payos/webhook')).toBe(true);
    expect(isExcludedRoute('/health/live')).toBe(true);
    expect(isExcludedRoute('/orders/:orderId/cancel')).toBe(false);
    expect(isExcludedRoute('/authors')).toBe(false);
    expect(isExcludedRoute('/admin/payments/:paymentId/confirm')).toBe(false);
  });

  it('maps actor, action, entity and success result', () => {
    const job = buildGatewayAuditJob(input());
    expect(job).toEqual({
      auditId: '55555555-5555-4555-8555-555555555555',
      source: 'gateway',
      occurredAt: '2026-12-10T08:00:00.000Z',
      actorUserId: USER,
      action: 'POST /admin/orders/:orderId/cancel',
      entityType: 'orders',
      entityId: ORDER,
      requestId: 'req-1',
      resultStatus: 'SUCCESS',
      changeSummary: { reason: 'customer request' },
      metadata: {
        route: 'POST /admin/orders/:orderId/cancel',
        httpStatus: 201,
        durationMs: 12,
        actorType: 'USER',
      },
      ipAddress: '203.0.113.10',
      userAgent: 'jest-agent',
    });
  });

  it('records failure with the final status and the stable error code', () => {
    const job = buildGatewayAuditJob(
      input({
        httpStatus: 409,
        error: new ConflictException('ASSIGNMENT_CHANGED:abc'),
      }),
    );
    expect(job?.resultStatus).toBe('FAILURE');
    expect(job?.metadata).toMatchObject({
      httpStatus: 409,
      errorCode: 'CONFLICT',
      errorReason: 'ASSIGNMENT_CHANGED',
    });
  });

  it('never stores a free-text error message and maps unknown errors to INTERNAL_ERROR', () => {
    expect(
      describeFailure(new ConflictException('Email already in use'), 409),
    ).toEqual({ errorCode: 'CONFLICT' });
    expect(describeFailure(new Error('db password wrong'), 500)).toEqual({
      errorCode: 'INTERNAL_ERROR',
    });
    expect(
      describeFailure(
        new HttpException({ code: 'VALIDATION_ERROR', message: 'x' }, 400),
        400,
      ),
    ).toEqual({ errorCode: 'VALIDATION_ERROR' });
  });

  it('skips a 401 without a verified actor but keeps an authenticated 401', () => {
    expect(
      buildGatewayAuditJob(
        input({ httpStatus: 401, actor: { type: 'ANONYMOUS' } }),
      ),
    ).toBeUndefined();
    expect(buildGatewayAuditJob(input({ httpStatus: 401 }))?.resultStatus).toBe(
      'FAILURE',
    );
  });

  it('never uses a secret path parameter as entity id and keeps only the template', () => {
    const job = buildGatewayAuditJob(
      input({
        routeTemplate: '/memory/access/:accessSessionId/unlock',
        params: { accessSessionId: SESSION },
        body: { pin: '123456' },
      }),
    );
    expect(job?.entityId).toBeUndefined();
    expect(job?.entityType).toBe('memory');
    expect(job?.action).toBe('POST /memory/access/:accessSessionId/unlock');
    expect(JSON.stringify(job)).not.toContain(SESSION);
    expect(JSON.stringify(job)).not.toContain('123456');
  });

  it('takes the last UUID parameter and ignores non-UUID ones', () => {
    expect(
      entityIdOf('/orders/:orderId/items/:ringItemId', {
        orderId: ORDER,
        ringItemId: 'not-a-uuid',
      }),
    ).toBe(ORDER);
    expect(
      entityIdOf('/memory/invitations/:invitationToken/accept', {
        invitationToken: ORDER,
      }),
    ).toBeUndefined();
    expect(entityTypeOf('/admin/catalog/templates/:id')).toBe('catalog');
    expect(entityTypeOf('/')).toBe('unknown');
  });

  it('takes the actor only from the verified principal or guest', () => {
    expect(
      auditActorOf({ userId: USER, customerIdentityId: IDENTITY }, undefined),
    ).toEqual({ type: 'USER', userId: USER, customerIdentityId: IDENTITY });
    expect(
      auditActorOf(undefined, {
        kind: 'VERIFIED_GUEST',
        customerIdentityId: IDENTITY,
      }),
    ).toEqual({ type: 'VERIFIED_GUEST', customerIdentityId: IDENTITY });
    expect(
      auditActorOf(undefined, {
        kind: 'GUEST_SESSION',
        guestSessionId: 'gs-1',
      }),
    ).toEqual({ type: 'GUEST_SESSION' });
    expect(auditActorOf(undefined, undefined)).toEqual({ type: 'ANONYMOUS' });
  });

  it('drops an invalid IP and cuts the user agent and action', () => {
    const job = buildGatewayAuditJob(
      input({
        ip: 'not-an-ip',
        userAgent: 'a'.repeat(900),
        routeTemplate: `/admin/${'x'.repeat(200)}`,
      }),
    );
    expect(job?.ipAddress).toBeUndefined();
    expect(job?.userAgent).toHaveLength(500);
    expect(job?.action).toHaveLength(100);
    expect(job?.entityType).toHaveLength(50);
  });
});
