import type { OnModuleDestroy } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { ClientGrpcProxy } from '@nestjs/microservices';
import type { Metadata } from '@grpc/grpc-js';
import { join } from 'node:path';
import { createOutgoingGrpcMetadata } from '@app/logger';
import { INTERNAL_GRPC_AUTH_METADATA_KEY } from '../constants/internal-grpc.constants';

/** Address and internal caller secret of another MEMORA service. */
export interface OutboundGrpcTarget {
  readonly url: string;
  readonly secret: string;
}

export interface OutboundGrpcConnectionOptions {
  /** Undefined when the target is not configured (optional in this environment). */
  readonly target: OutboundGrpcTarget | undefined;
  /** Proto packages, for example `memora.experience.v1`. */
  readonly packages: readonly string[];
  /** Proto files relative to `proto/`, for example `experience/v1/platform.proto`. */
  readonly protoFiles: readonly string[];
  /**
   * Calls wait for the target to accept connections instead of failing at once; each adapter's own
   * timeout still applies. For a service that calls itself: its workers start before it listens.
   */
  readonly waitForReady?: boolean;
}

/**
 * One gRPC connection from this service to one other service, shared by every adapter that
 * calls it (docs/architecture/business-service-structure.md section 6.1). Same loader options
 * as the gRPC servers (`longs: String`, `keepCase: false`). Adapters keep their own timeouts and
 * error mapping. Never log the secret.
 */
export class OutboundGrpcConnection implements OnModuleDestroy {
  private readonly proxy?: ClientGrpcProxy;
  private readonly secret?: string;
  private readonly waitForReady: boolean;

  constructor(options: OutboundGrpcConnectionOptions) {
    this.waitForReady = options.waitForReady ?? false;
    if (options.target === undefined) {
      return;
    }
    const protoRoot = join(process.cwd(), 'proto');
    this.secret = options.target.secret;
    this.proxy = new ClientGrpcProxy({
      url: options.target.url,
      package: [...options.packages],
      protoPath: options.protoFiles.map((file) => join(protoRoot, file)),
      loader: { includeDirs: [protoRoot], keepCase: false, longs: String },
    });
  }

  /** False when the target is not configured; adapters then fail with their own 503. */
  get isConfigured(): boolean {
    return this.proxy !== undefined;
  }

  /** The typed client of one gRPC service on this connection. */
  service<T extends object>(serviceName: string): T {
    if (this.proxy === undefined) {
      throw new Error(
        `Outbound gRPC target for ${serviceName} is not configured`,
      );
    }
    return this.proxy.getService<T>(serviceName);
  }

  /** Outgoing metadata with the request correlation id and the target's internal secret. */
  metadata(): Metadata {
    const metadata = createOutgoingGrpcMetadata();
    if (this.secret !== undefined) {
      metadata.set(INTERNAL_GRPC_AUTH_METADATA_KEY, this.secret);
    }
    if (this.waitForReady) {
      metadata.setOptions({ waitForReady: true });
    }
    return metadata;
  }

  onModuleDestroy(): void {
    this.proxy?.close();
  }
}

/** Reads `<urlKey>` and `<secretKey>`; returns undefined unless both are set. */
export function readOutboundGrpcTarget(
  config: ConfigService,
  urlKey: string,
  secretKey: string,
): OutboundGrpcTarget | undefined {
  const url = config.get<string>(urlKey);
  const secret = config.get<string>(secretKey);
  return url && secret ? { url, secret } : undefined;
}
