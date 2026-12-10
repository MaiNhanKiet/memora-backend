import {
  Inject,
  Injectable,
  Logger,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';
import { REQUEST_ID_HEADER } from '@app/logger';
import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { Observable, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import {
  AUDITED_METHODS,
  auditActorOf,
  buildGatewayAuditJob,
  isExcludedRoute,
  joinRouteTemplate,
  type AuditPrincipal,
} from '../capture/gateway-audit-event';
import {
  PLATFORM_AUDIT_PUBLISHER,
  type PlatformAuditPublisher,
} from '../queue/platform-audit.publisher';
import { clientIpOf } from '../../../../common/http/trusted-client-ip';

interface AuditableRequest extends Request {
  user?: AuditPrincipal;
  guest?: GatewayGuest;
  file?: unknown;
  files?: unknown;
}

/**
 * Platform audit of every Gateway write request (plan B1). Registered first among the global
 * interceptors, so it wraps the others and sees exactly the exception the exception filter
 * receives. It runs only after the guards allowed the request: guard rejections (401 before
 * authentication, 403) are not recorded.
 *
 * The row is built when the response is finished (`finish`, or `close` for an aborted
 * response): `response.statusCode` is then the final status, including the status the
 * HttpExceptionFilter wrote for a mapped error, and the stable error code comes from the
 * exception captured by `catchError` (rethrown unchanged). Publishing is fire and forget and
 * any failure is logged, so the audit can never change or delay the response.
 */
@Injectable()
export class PlatformAuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger(PlatformAuditInterceptor.name);

  constructor(
    @Inject(PLATFORM_AUDIT_PUBLISHER)
    private readonly publisher: PlatformAuditPublisher,
  ) {}

  intercept(
    context: ExecutionContext,
    next: CallHandler<unknown>,
  ): Observable<unknown> {
    if (context.getType() !== 'http' || !this.publisher.enabled) {
      return next.handle();
    }
    const http = context.switchToHttp();
    const request = http.getRequest<AuditableRequest>();
    const response = http.getResponse<Response>();
    if (!AUDITED_METHODS.has(request.method)) return next.handle();
    const routeTemplate = joinRouteTemplate(
      Reflect.getMetadata(PATH_METADATA, context.getClass()),
      Reflect.getMetadata(PATH_METADATA, context.getHandler()),
    );
    if (isExcludedRoute(routeTemplate)) return next.handle();

    const params: Record<string, unknown> = { ...request.params };
    const occurredAt = new Date();
    const startedAt = Date.now();
    let error: unknown;
    let recorded = false;
    const onDone = (): void => {
      if (recorded) return;
      recorded = true;
      this.record(request, response, {
        routeTemplate,
        params,
        occurredAt,
        durationMs: Date.now() - startedAt,
        error,
      });
    };
    response.once('finish', onDone);
    response.once('close', onDone);

    return next.handle().pipe(
      catchError((thrown: unknown) => {
        error = thrown;
        return throwError(() => thrown);
      }),
    );
  }

  /** Runs in a response event listener: must never throw. */
  private record(
    request: AuditableRequest,
    response: Response,
    capture: {
      routeTemplate: string;
      params: Record<string, unknown>;
      occurredAt: Date;
      durationMs: number;
      error: unknown;
    },
  ): void {
    const requestId = readHeader(request, REQUEST_ID_HEADER);
    try {
      const job = buildGatewayAuditJob({
        auditId: randomUUID(),
        occurredAt: capture.occurredAt,
        method: request.method,
        routeTemplate: capture.routeTemplate,
        params: capture.params,
        actor: auditActorOf(request.user, request.guest),
        httpStatus: response.statusCode,
        error: capture.error,
        durationMs: capture.durationMs,
        requestId,
        ip: clientIpOf(request),
        userAgent: readHeader(request, 'user-agent'),
        body: request.body as unknown,
        contentType: readHeader(request, 'content-type'),
        file: request.file,
        files: request.files,
      });
      if (job !== undefined) this.publisher.publish(job);
    } catch (failure: unknown) {
      this.logger.error(
        `Audit event not built requestId=${requestId ?? 'unknown'} error=${failure instanceof Error ? failure.name : 'unknown'}`,
      );
    }
  }
}

function readHeader(request: Request, name: string): string | undefined {
  const value = request.headers[name];
  if (typeof value === 'string') return value;
  return Array.isArray(value) && typeof value[0] === 'string'
    ? value[0]
    : undefined;
}
