import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import { status as GrpcStatus } from '@grpc/grpc-js';
import { firstValueFrom, timeout, TimeoutError } from 'rxjs';
import { INTERNAL_GRPC_AUTH_METADATA_KEY } from '@app/common';
import type {
  CatalogServiceClient,
  TemplateEngravingSpecResponse,
} from '@app/contracts';
import { createOutgoingGrpcMetadata } from '@app/logger';
import {
  ENGRAVING_SPEC_PORT,
  type EngravingSpec,
  type EngravingSpecPort,
  type EngravingSurfaceInfo,
} from '../engraving-spec.port';
import {
  COMMERCE_RPC_TIMEOUT_MS,
  COMMERCE_UNAVAILABLE,
} from './commerce-order-personalization-context.adapter';

export const COMMERCE_CATALOG_GRPC_CLIENT = Symbol(
  'COMMERCE_CATALOG_GRPC_CLIENT',
);
export const COMMERCE_CATALOG_SERVICE_NAME = 'CatalogService';
export const ENGRAVING_SPEC_MISSING = 'ENGRAVING_SPEC_MISSING';

const SURFACE_TYPES: readonly string[] = ['PLANE', 'CYLINDER', 'UNROLLED_ARC'];

/**
 * Real EngravingSpecPort: Commerce `CatalogService.GetTemplateEngravingSpec` by template
 * variant, with the Commerce internal secret. FAILED_PRECONDITION -> 409 ENGRAVING_SPEC_MISSING;
 * any other failure or an unreadable answer -> 503 COMMERCE_UNAVAILABLE.
 */
@Injectable()
export class CommerceEngravingSpecAdapter
  implements EngravingSpecPort, OnModuleInit
{
  private readonly logger = new Logger(CommerceEngravingSpecAdapter.name);
  private catalog!: CatalogServiceClient;
  private readonly internalSecret: string;

  constructor(
    @Inject(COMMERCE_CATALOG_GRPC_CLIENT) private readonly client: ClientGrpc,
    configService: ConfigService,
  ) {
    this.internalSecret = configService.getOrThrow<string>(
      'operations.commerceInternalGrpcSecret',
    );
  }

  onModuleInit(): void {
    this.catalog = this.client.getService<CatalogServiceClient>(
      COMMERCE_CATALOG_SERVICE_NAME,
    );
  }

  async getByTemplateVariant(
    templateVariantId: string,
  ): Promise<EngravingSpec> {
    const metadata = createOutgoingGrpcMetadata();
    metadata.set(INTERNAL_GRPC_AUTH_METADATA_KEY, this.internalSecret);
    let response: TemplateEngravingSpecResponse;
    try {
      response = await firstValueFrom(
        this.catalog
          .getTemplateEngravingSpec({ templateVariantId }, metadata)
          .pipe(timeout(COMMERCE_RPC_TIMEOUT_MS)),
      );
    } catch (error: unknown) {
      const code = readGrpcCode(error);
      if (code === GrpcStatus.FAILED_PRECONDITION) {
        throw new ConflictException(ENGRAVING_SPEC_MISSING);
      }
      this.logger.warn(
        `Commerce engraving spec failed: ${error instanceof TimeoutError ? 'timeout' : String(code ?? 'unknown')}`,
      );
      throw new ServiceUnavailableException(COMMERCE_UNAVAILABLE);
    }
    try {
      return mapSpec(response);
    } catch {
      this.logger.warn('Commerce returned an unmappable engraving spec');
      throw new ServiceUnavailableException(COMMERCE_UNAVAILABLE);
    }
  }
}

export const engravingSpecProvider = {
  provide: ENGRAVING_SPEC_PORT,
  useExisting: CommerceEngravingSpecAdapter,
};

function readGrpcCode(error: unknown): number | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = error.code;
    return typeof code === 'number' ? code : undefined;
  }
  return undefined;
}

function optionalNumber(value: number | null | undefined): number | undefined {
  return typeof value === 'number' ? value : undefined;
}

function parseJson(text: string | undefined | null): unknown {
  return text === undefined || text === null || text === ''
    ? {}
    : (JSON.parse(text) as unknown);
}

function mapSpec(response: TemplateEngravingSpecResponse): EngravingSpec {
  const surfaces = (response.surfaces ?? []).map(
    (surface): EngravingSurfaceInfo => {
      if (!isSurfaceType(surface.surfaceType)) {
        throw new Error('Unknown surface type');
      }
      const thetaMinDeg = optionalNumber(surface.thetaMinDeg);
      const thetaMaxDeg = optionalNumber(surface.thetaMaxDeg);
      const vMinMm = optionalNumber(surface.vMinMm);
      const vMaxMm = optionalNumber(surface.vMaxMm);
      return {
        surfaceId: surface.surfaceId,
        surfaceType: surface.surfaceType,
        ...(thetaMinDeg === undefined ? {} : { thetaMinDeg }),
        ...(thetaMaxDeg === undefined ? {} : { thetaMaxDeg }),
        ...(vMinMm === undefined ? {} : { vMinMm }),
        ...(vMaxMm === undefined ? {} : { vMaxMm }),
        surface: parseJson(surface.surfaceJson),
      };
    },
  );
  return {
    mappingVersion: response.mappingVersion ?? '',
    constraintsHash: response.constraintsHash,
    surfaces,
    packages: parseJson(response.packagesJson),
  };
}

function isSurfaceType(
  value: string,
): value is EngravingSurfaceInfo['surfaceType'] {
  return SURFACE_TYPES.includes(value);
}
