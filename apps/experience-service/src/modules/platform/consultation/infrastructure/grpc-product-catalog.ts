import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientGrpcProxy } from '@nestjs/microservices';
import { join } from 'node:path';
import { firstValueFrom, timeout } from 'rxjs';
import { INTERNAL_GRPC_AUTH_METADATA_KEY } from '@app/common';
import type { AdviceTemplate, CatalogServiceClient } from '@app/contracts';
import { createOutgoingGrpcMetadata } from '@app/logger';
import {
  ProductCatalog,
  type CatalogOptions,
  type ProductCandidateRecord,
  type ProductSearchInput,
  type ProductSearchResult,
} from '../application/consultation.ports';

/** Catalog options change rarely; refresh at most every 10 minutes. */
export const CATALOG_OPTIONS_TTL_MS = 10 * 60 * 1000;
export const CATALOG_OPTIONS_TIMEOUT_MS = 1500;
const MAX_GEMSTONE_OPTIONS = 100;

/**
 * ProductCatalog over Commerce `CatalogService` (internal secret, read-only RPCs):
 * ListMaterials + ListGemstoneOptions for the analyze catalog, SearchTemplatesForAdvice for
 * product candidates. Disabled (undefined / []) when COMMERCE_GRPC_URL is not set; any
 * failure is logged and degrades to no product data.
 */
@Injectable()
export class GrpcProductCatalog
  extends ProductCatalog
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(GrpcProductCatalog.name);
  private proxy: ClientGrpcProxy | undefined;
  private catalog: CatalogServiceClient | undefined;
  private cached: { at: number; value: CatalogOptions } | undefined;

  constructor(private readonly config: ConfigService) {
    super();
  }

  onModuleInit(): void {
    const url = this.config.get<string>('experience.commerceGrpcUrl');
    if (url === undefined || this.secret() === undefined) {
      this.logger.log(
        'Commerce catalog not configured: chat without product data',
      );
      return;
    }
    this.proxy = new ClientGrpcProxy({
      url,
      package: 'memora.commerce.v1',
      protoPath: join(process.cwd(), 'proto', 'commerce/v1/catalog.proto'),
      loader: {
        includeDirs: [join(process.cwd(), 'proto')],
        longs: String,
        keepCase: false,
      },
    });
    this.catalog =
      this.proxy.getService<CatalogServiceClient>('CatalogService');
  }

  onModuleDestroy(): void {
    this.proxy?.close();
  }

  async options(): Promise<CatalogOptions | undefined> {
    if (
      this.cached !== undefined &&
      Date.now() - this.cached.at < CATALOG_OPTIONS_TTL_MS
    ) {
      return this.cached.value;
    }
    const catalog = this.catalog;
    if (catalog === undefined) {
      return undefined;
    }
    try {
      const [materials, gemstones] = await Promise.all([
        firstValueFrom(
          catalog
            .listMaterials({ status: 'ACTIVE' }, this.metadata())
            .pipe(timeout(CATALOG_OPTIONS_TIMEOUT_MS)),
        ),
        firstValueFrom(
          catalog
            .listGemstoneOptions(
              { pagination: { page: 1, limit: MAX_GEMSTONE_OPTIONS } },
              this.metadata(),
            )
            .pipe(timeout(CATALOG_OPTIONS_TIMEOUT_MS)),
        ),
      ]);
      const value: CatalogOptions = {
        materials: distinctLower(
          (materials.data ?? []).map((m) => m.metalType),
        ),
        gemstones: distinctLower(
          (gemstones.data ?? []).map((g) => g.stoneType),
        ),
      };
      this.cached = { at: Date.now(), value };
      return value;
    } catch (error: unknown) {
      this.logger.warn(`Commerce catalog options failed: ${describe(error)}`);
      // A stale list is better than none.
      return this.cached?.value;
    }
  }

  async search(input: ProductSearchInput): Promise<ProductSearchResult> {
    const none: ProductSearchResult = { candidates: [], refStatus: '' };
    const catalog = this.catalog;
    if (catalog === undefined || input.timeoutMs <= 0) {
      return none;
    }
    try {
      const response = await firstValueFrom(
        catalog
          .searchTemplatesForAdvice(
            {
              ...(input.budgetMaxVnd === undefined
                ? {}
                : { budgetMaxVnd: input.budgetMaxVnd }),
              materialFamilies: input.materialFamilies,
              gemstoneTypes: input.gemstoneTypes,
              ...(input.personalizationPackage === undefined
                ? {}
                : { personalizationPackage: input.personalizationPackage }),
              limit: input.limit,
              ...(input.templateId === undefined
                ? {}
                : { templateId: input.templateId }),
              ...(input.templateRef === undefined
                ? {}
                : { templateRef: input.templateRef }),
            },
            this.metadata(),
          )
          .pipe(timeout(input.timeoutMs)),
      );
      return {
        candidates: (response.items ?? []).map(toCandidate),
        refStatus: toRefStatus(response.refStatus),
      };
    } catch (error: unknown) {
      this.logger.warn(`Commerce advice search failed: ${describe(error)}`);
      return none;
    }
  }

  private secret(): string | undefined {
    return this.config.get<string>('experience.commerceInternalGrpcSecret');
  }

  private metadata() {
    const metadata = createOutgoingGrpcMetadata();
    metadata.set(INTERNAL_GRPC_AUTH_METADATA_KEY, this.secret() ?? '');
    return metadata;
  }
}

function toCandidate(item: AdviceTemplate): ProductCandidateRecord {
  return {
    templateId: item.templateId,
    code: item.code,
    name: item.name,
    priceFromVnd: Number(item.priceFromVnd ?? 0),
    currency: item.currency || 'VND',
    priceFromVariantId: item.priceFromVariantId ?? '',
    priceFromMaterial: item.priceFromMaterial?.name ?? '',
    materials: (item.materials ?? []).map((m) => m.name),
    personalizationPackages: item.supportedPersonalizationPackages ?? [],
    availability:
      item.availability === 'READY' || item.availability === 'MADE_TO_ORDER'
        ? item.availability
        : '',
    materialPrices: (item.materials ?? []).map((m) => ({
      name: m.name,
      family: m.family,
      priceFromVnd: Number(m.priceFromVnd ?? 0),
    })),
    gemstoneTypes: item.gemstoneTypes ?? [],
  };
}

function toRefStatus(
  value: string | undefined,
): ProductSearchResult['refStatus'] {
  return value === 'MATCHED' ||
    value === 'AMBIGUOUS' ||
    value === 'NOT_SOLD' ||
    value === 'NOT_FOUND'
    ? value
    : '';
}

function distinctLower(values: Array<string | undefined>): string[] {
  const out = new Set<string>();
  for (const value of values) {
    const v = (value ?? '').trim().toLowerCase();
    if (v !== '' && v.length <= 80) {
      out.add(v);
    }
  }
  return [...out].slice(0, 50);
}

function describe(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return `grpc ${String(error.code)}`;
  }
  return error instanceof Error ? error.name : 'unknown';
}
