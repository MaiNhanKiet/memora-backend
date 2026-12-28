import {
  HttpException,
  HttpStatus,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ClientsProviderAsyncOptions, Transport } from '@nestjs/microservices';
import {
  ERROR_CODES,
  INTERNAL_GRPC_AUTH_METADATA_KEY,
  isRecord,
  mapGrpcErrorToHttpException,
} from '@app/common';
import { createOutgoingGrpcMetadata } from '@app/logger';
import type { Metadata } from '@grpc/grpc-js';
import { join } from 'node:path';
import { Observable, firstValueFrom, timeout } from 'rxjs';

export const DOMAIN_RPC_TIMEOUT_MS = 5000;

export interface DomainGrpcClientDefinition {
  /** Injection token, for example COMMERCE_CATALOG_GRPC_CLIENT. */
  readonly name: string;
  /** ConfigService key of the service URL, for example apiGateway.commerceGrpcUrl. */
  readonly urlConfigKey: string;
  /** proto package, for example memora.catalog.v1. */
  readonly protoPackage: string;
  /** Proto file relative to proto/, for example catalog/v1/catalog.proto. */
  readonly protoFile: string;
  /**
   * When true, an unset URL does not fail boot: the client gets an unroutable
   * placeholder target and the matching DomainGrpcClient answers 503 on use.
   */
  readonly optional?: boolean;
}

/** Placeholder target for an optional service that is not configured. */
export const UNCONFIGURED_GRPC_URL = 'unconfigured.invalid:1';

/**
 * `ClientsModule.registerAsync([domainGrpcClientOptions({...})])` for one domain
 * proto. The URL is read with getOrThrow, so the Gateway fails fast at boot when
 * the matching <SERVICE>_GRPC_URL is missing.
 */
export function domainGrpcClientOptions(
  definition: DomainGrpcClientDefinition,
): ClientsProviderAsyncOptions {
  return {
    name: definition.name,
    imports: [ConfigModule],
    inject: [ConfigService],
    useFactory: (configService: ConfigService) => ({
      transport: Transport.GRPC,
      options: {
        url:
          definition.optional === true
            ? (configService.get<string>(definition.urlConfigKey) ??
              UNCONFIGURED_GRPC_URL)
            : configService.getOrThrow<string>(definition.urlConfigKey),
        package: definition.protoPackage,
        protoPath: join(process.cwd(), 'proto', definition.protoFile),
        loader: {
          includeDirs: [join(process.cwd(), 'proto')],
          longs: String,
          arrays: true,
          keepCase: false,
        },
      },
    }),
  };
}

/**
 * Base class for a Gateway client of one domain proto. Subclass it, resolve the
 * gRPC service in onModuleInit, and wrap each RPC with `this.unary(...)`.
 * `unary` adds the internal caller secret and request correlation metadata,
 * applies the timeout and maps gRPC failures to HTTP exceptions.
 */
export abstract class DomainGrpcClient {
  protected constructor(
    configService: ConfigService,
    secretConfigKey: string,
    options?: {
      readonly optional?: boolean;
      /**
       * Codes of a 503 the screen must tell apart from "the service is down", also listed in
       * `PUBLIC_SERVER_ERROR_MESSAGES`. The shared mapper drops the message of every other 5xx.
       */
      readonly outageReasons?: readonly string[];
      /**
       * Codes sent as INVALID_ARGUMENT that are answered as 422: the request is right, what it points
       * to cannot be used. gRPC has no status of its own for it.
       */
      readonly unprocessableReasons?: readonly string[];
    },
  ) {
    this.outageReasons = options?.outageReasons ?? [];
    this.unprocessableReasons = options?.unprocessableReasons ?? [];
    this.internalSecret =
      options?.optional === true
        ? configService.get<string>(secretConfigKey)
        : configService.getOrThrow<string>(secretConfigKey);
  }

  private readonly internalSecret: string | undefined;
  private readonly outageReasons: readonly string[];
  private readonly unprocessableReasons: readonly string[];

  /** Override to adapt gRPC failures of one domain; default is the shared mapper. */
  protected mapError(error: unknown): HttpException {
    const details = isRecord(error) ? error.details : undefined;
    const isOneOf = (codes: readonly string[]) =>
      codes.some((code) => code === details);
    if (isOneOf(this.outageReasons)) {
      return new HttpException(
        {
          statusCode: HttpStatus.SERVICE_UNAVAILABLE,
          code: ERROR_CODES.SERVICE_UNAVAILABLE,
          message: details,
        },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    if (isOneOf(this.unprocessableReasons)) {
      return new HttpException(
        {
          statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
          code: ERROR_CODES.BAD_REQUEST,
          message: details,
        },
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    return mapGrpcErrorToHttpException(error);
  }

  protected async unary<T>(
    call: (metadata: Metadata) => Observable<T>,
    timeoutMs: number = DOMAIN_RPC_TIMEOUT_MS,
  ): Promise<T> {
    if (this.internalSecret === undefined) {
      throw new ServiceUnavailableException();
    }
    const metadata = createOutgoingGrpcMetadata();
    metadata.set(INTERNAL_GRPC_AUTH_METADATA_KEY, this.internalSecret);
    try {
      return await firstValueFrom(call(metadata).pipe(timeout(timeoutMs)));
    } catch (error: unknown) {
      throw this.mapError(error);
    }
  }
}
