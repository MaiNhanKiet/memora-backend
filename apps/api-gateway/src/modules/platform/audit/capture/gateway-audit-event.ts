import { HttpException } from '@nestjs/common';
import { isIP } from 'node:net';
import {
  PLATFORM_AUDIT_LIMITS,
  PLATFORM_AUDIT_RESULT,
  PLATFORM_AUDIT_SOURCE,
  type PlatformAuditJob,
} from '@app/contracts';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import {
  summarizeRequestBody,
  type AuditBodySource,
} from './audit-body-redaction';

/** Write methods recorded by the platform audit (plan D5). */
export const AUDITED_METHODS: ReadonlySet<string> = new Set([
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
]);

/**
 * Route templates never recorded (plan B1 and section 6, APPROVED): `/auth/*` (IAM records its
 * own security events, bodies hold credentials), the PayOS webhook (external callback, signed
 * body) and health. The Gateway has no internal HTTP route today.
 */
const EXCLUDED_ROUTE_PREFIXES: readonly string[] = ['/auth/', '/health/'];
const EXCLUDED_ROUTES: ReadonlySet<string> = new Set([
  '/auth',
  '/health',
  '/payments/payos/webhook',
]);

/** Path parameters that carry a secret: never stored, never used as entity id. */
export const SECRET_PATH_PARAMS: readonly string[] = [
  'accessSessionId',
  'sessionToken',
  'token',
  'invitationToken',
  'code',
];
const secretParams = new Set(
  SECRET_PATH_PARAMS.map((name) => name.toLowerCase()),
);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STABLE_CODE = /^[A-Z][A-Z0-9_]{1,63}$/;

/** `@Controller` path + method path, e.g. `/orders/:orderId/cancel` (no global prefix). */
export function joinRouteTemplate(
  controllerPath: unknown,
  handlerPath: unknown,
): string {
  const parts = [firstPath(controllerPath), firstPath(handlerPath)]
    .map((part) => part.replace(/^\/+|\/+$/g, ''))
    .filter((part) => part.length > 0);
  return `/${parts.join('/')}`;
}

function firstPath(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
  return '';
}

export function isExcludedRoute(template: string): boolean {
  return (
    EXCLUDED_ROUTES.has(template) ||
    EXCLUDED_ROUTE_PREFIXES.some((prefix) => template.startsWith(prefix))
  );
}

/** First resource segment, after `admin/` when present (`/admin/orders/:id` -> `orders`). */
export function entityTypeOf(template: string): string {
  const segments = template
    .split('/')
    .filter((segment) => segment.length > 0 && !segment.startsWith(':'));
  const resource = segments[0] === 'admin' ? segments[1] : segments[0];
  return (resource ?? 'unknown').slice(0, PLATFORM_AUDIT_LIMITS.ENTITY_TYPE);
}

/** Last UUID path parameter of the template that is not a secret parameter. */
export function entityIdOf(
  template: string,
  params: Readonly<Record<string, unknown>> | undefined,
): string | undefined {
  const names = template
    .split('/')
    .filter((segment) => segment.startsWith(':'))
    .map((segment) => segment.slice(1).replace(/\?$/, ''));
  for (const name of names.reverse()) {
    if (secretParams.has(name.toLowerCase())) continue;
    const value = params?.[name];
    if (typeof value === 'string' && UUID.test(value)) {
      return value.toLowerCase();
    }
  }
  return undefined;
}

const STATUS_CODES: Readonly<Record<number, string>> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  412: 'PRECONDITION_FAILED',
  413: 'PAYLOAD_TOO_LARGE',
  429: 'TOO_MANY_REQUESTS',
  503: 'SERVICE_UNAVAILABLE',
  504: 'GATEWAY_TIMEOUT',
};

/**
 * Stable error code of a failed request: the `code` of the HttpException payload when it is a
 * stable code, otherwise the code of the final HTTP status; `errorReason` is an upper-case
 * domain reason from the message (`ASSIGNMENT_CHANGED:<id>` keeps `ASSIGNMENT_CHANGED`).
 * Free-text messages are never stored.
 */
export function describeFailure(
  error: unknown,
  httpStatus: number,
): { errorCode: string; errorReason?: string } {
  const fallback =
    STATUS_CODES[httpStatus] ??
    (httpStatus >= 500 ? 'INTERNAL_ERROR' : 'HTTP_ERROR');
  if (!(error instanceof HttpException)) return { errorCode: fallback };
  const payload = error.getResponse();
  const record =
    typeof payload === 'object' && payload !== null
      ? (payload as Record<string, unknown>)
      : undefined;
  const code =
    typeof record?.code === 'string' && STABLE_CODE.test(record.code)
      ? record.code
      : fallback;
  const message =
    typeof payload === 'string'
      ? payload
      : typeof record?.message === 'string'
        ? record.message
        : undefined;
  const reason = message?.split(':')[0];
  return reason !== undefined && STABLE_CODE.test(reason) && reason !== code
    ? { errorCode: code, errorReason: reason }
    : { errorCode: code };
}

/** Authenticated principal as JwtAuthGuard attaches it (`request.user`). */
export interface AuditPrincipal {
  readonly userId: string;
  readonly customerIdentityId?: string;
}

export type AuditActorType =
  'USER' | 'VERIFIED_GUEST' | 'GUEST_SESSION' | 'ANONYMOUS';

export interface AuditActor {
  readonly type: AuditActorType;
  readonly userId?: string;
  readonly customerIdentityId?: string;
}

/** Actor only from what JwtAuthGuard verified; never from body, query or client headers. */
export function auditActorOf(
  user: AuditPrincipal | undefined,
  guest: GatewayGuest | undefined,
): AuditActor {
  if (user !== undefined && UUID.test(user.userId)) {
    const customerIdentityId =
      typeof user.customerIdentityId === 'string' &&
      UUID.test(user.customerIdentityId)
        ? user.customerIdentityId.toLowerCase()
        : undefined;
    return {
      type: 'USER',
      userId: user.userId.toLowerCase(),
      ...(customerIdentityId === undefined ? {} : { customerIdentityId }),
    };
  }
  if (guest?.kind === 'VERIFIED_GUEST' && UUID.test(guest.customerIdentityId)) {
    return {
      type: 'VERIFIED_GUEST',
      customerIdentityId: guest.customerIdentityId.toLowerCase(),
    };
  }
  if (guest?.kind === 'GUEST_SESSION') return { type: 'GUEST_SESSION' };
  return { type: 'ANONYMOUS' };
}

export interface GatewayAuditInput extends AuditBodySource {
  readonly auditId: string;
  readonly occurredAt: Date;
  readonly method: string;
  readonly routeTemplate: string;
  readonly params?: Readonly<Record<string, unknown>>;
  readonly actor: AuditActor;
  readonly httpStatus: number;
  /** The exception the handler (or a pipe or route interceptor) threw, if any. */
  readonly error?: unknown;
  readonly durationMs: number;
  readonly requestId?: string;
  readonly ip?: string;
  readonly userAgent?: string;
}

/**
 * Builds the `platform-audit` job of one Gateway write request, or undefined when the request
 * is not recorded (a 401 without a verified actor, plan B1). Only the route template is kept:
 * never the real path, the query string, or any header other than the user agent.
 */
export function buildGatewayAuditJob(
  input: GatewayAuditInput,
): PlatformAuditJob | undefined {
  if (input.httpStatus === 401 && input.actor.type === 'ANONYMOUS') {
    return undefined;
  }
  const route = `${input.method} ${input.routeTemplate}`;
  const success = input.httpStatus >= 200 && input.httpStatus < 300;
  const entityId = entityIdOf(input.routeTemplate, input.params);
  const failure = success
    ? undefined
    : describeFailure(input.error, input.httpStatus);
  const ip =
    input.ip !== undefined && isIP(input.ip) !== 0 ? input.ip : undefined;
  const userAgent = input.userAgent
    ?.trim()
    .slice(0, PLATFORM_AUDIT_LIMITS.USER_AGENT);
  return {
    auditId: input.auditId,
    source: PLATFORM_AUDIT_SOURCE.GATEWAY,
    occurredAt: input.occurredAt.toISOString(),
    ...(input.actor.userId === undefined
      ? {}
      : { actorUserId: input.actor.userId }),
    ...(input.actor.customerIdentityId === undefined
      ? {}
      : { actorCustomerIdentityId: input.actor.customerIdentityId }),
    action: route.slice(0, PLATFORM_AUDIT_LIMITS.ACTION),
    entityType: entityTypeOf(input.routeTemplate),
    ...(entityId === undefined ? {} : { entityId }),
    ...(input.requestId === undefined ? {} : { requestId: input.requestId }),
    resultStatus: success
      ? PLATFORM_AUDIT_RESULT.SUCCESS
      : PLATFORM_AUDIT_RESULT.FAILURE,
    changeSummary: summarizeRequestBody(input),
    metadata: {
      route,
      httpStatus: input.httpStatus,
      durationMs: input.durationMs,
      actorType: input.actor.type,
      ...(failure ?? {}),
    },
    ...(ip === undefined ? {} : { ipAddress: ip }),
    ...(userAgent === undefined || userAgent === '' ? {} : { userAgent }),
  };
}
