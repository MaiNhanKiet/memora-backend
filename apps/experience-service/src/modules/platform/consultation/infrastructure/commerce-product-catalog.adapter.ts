import { Inject, Injectable, Logger } from '@nestjs/common';
import { firstValueFrom, timeout, type Observable } from 'rxjs';
import type { OutboundGrpcConnection } from '@app/common';
import {
  CATALOG_ADVICE_SERVICE_NAME,
  type CatalogAdviceServiceClient,
  type CatalogAdvisedRing,
} from '@app/contracts';
import { COMMERCE_GRPC } from '../../../shared/commerce-grpc/commerce-grpc.module';
import {
  ProductCatalog,
  type CatalogOptions,
  type ProductCandidateRecord,
  type ProductSearchInput,
  type ProductSearchResult,
} from '../application/consultation.ports';

/** The choices change rarely; they are read at most every 10 minutes. */
export const CATALOG_OPTIONS_TTL_MS = 10 * 60 * 1000;
export const CATALOG_OPTIONS_TIMEOUT_MS = 1500;
/** /v1/analyze accepts 50 values of 80 characters. */
const MAX_OPTIONS = 50;
const MAX_OPTION_LENGTH = 80;

/** `CatalogAdviceService` of Commerce. A failure is logged and means: no product data. */
@Injectable()
export class GrpcProductCatalog extends ProductCatalog {
  private readonly logger = new Logger(GrpcProductCatalog.name);
  private cached: { at: number; value: CatalogOptions } | undefined;

  constructor(
    @Inject(COMMERCE_GRPC) private readonly commerce: OutboundGrpcConnection,
  ) {
    super();
  }

  async options(): Promise<CatalogOptions | undefined> {
    if (
      this.cached !== undefined &&
      Date.now() - this.cached.at < CATALOG_OPTIONS_TTL_MS
    ) {
      return this.cached.value;
    }
    const choices = await this.call(
      'choices',
      CATALOG_OPTIONS_TIMEOUT_MS,
      (c) => c.getRingChoices({}, this.commerce.metadata()),
    );
    // A stale list is better than none.
    if (choices === undefined) return this.cached?.value;
    const value: CatalogOptions = {
      materials: toOptions(choices.materialFamilies),
      gemstones: toOptions(choices.gemstoneTypes),
    };
    this.cached = { at: Date.now(), value };
    return value;
  }

  async search(
    input: ProductSearchInput,
  ): Promise<ProductSearchResult | undefined> {
    if (input.timeoutMs <= 0) return undefined;
    const {
      budgetMaxVnd,
      engravingType,
      ringName,
      templateId,
      limit,
      materialFamilies,
      gemstoneTypes,
      timeoutMs,
    } = input;
    const response = await this.call('search', timeoutMs, (catalog) =>
      catalog.searchRings(
        {
          materials: materialFamilies,
          gemstoneTypes,
          limit,
          ...(budgetMaxVnd !== undefined && {
            budgetMaxVnd: String(Math.trunc(budgetMaxVnd)),
          }),
          ...(engravingType !== undefined && { engravingType }),
          ...(ringName !== undefined && { ringName }),
          ...(templateId !== undefined && { templateId }),
        },
        this.commerce.metadata(),
      ),
    );
    return (
      response && {
        candidates: (response.data ?? []).map(toCandidate),
        soldOutCount: response.soldOutCount ?? 0,
        nameStatus: response.nameStatus || '',
      }
    );
  }

  private async call<T extends object>(
    what: string,
    timeoutMs: number,
    send: (catalog: CatalogAdviceServiceClient) => Observable<T>,
  ): Promise<Partial<T> | undefined> {
    if (!this.commerce.isConfigured) return undefined;
    try {
      const catalog = this.commerce.service<CatalogAdviceServiceClient>(
        CATALOG_ADVICE_SERVICE_NAME,
      );
      return await firstValueFrom(send(catalog).pipe(timeout(timeoutMs)));
    } catch (error: unknown) {
      this.logger.warn(`Commerce ring ${what} failed: ${describe(error)}`);
      return undefined;
    }
  }
}

function toCandidate(ring: CatalogAdvisedRing): ProductCandidateRecord {
  return {
    templateId: ring.templateId,
    code: ring.code,
    name: ring.name,
    priceFromVnd: Number(ring.priceFromVnd),
    priceFromVariantId: ring.priceFromVariantId,
    inStock: ring.inStock === true,
    materialPrices: (ring.materials ?? []).map((material) => ({
      name: material.name,
      family: material.family,
      priceFromVnd: Number(material.priceFromVnd),
    })),
    engravingTypes: ring.engravingTypes ?? [],
    gemstoneTypes: ring.gemstoneTypes ?? [],
  };
}

function toOptions(values: readonly string[] = []): string[] {
  const options = values
    .map((value) => value.trim().toLowerCase())
    .filter((value) => value !== '' && value.length <= MAX_OPTION_LENGTH);
  return [...new Set(options)].slice(0, MAX_OPTIONS);
}

function describe(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return `grpc ${String(error.code)}`;
  }
  return error instanceof Error ? error.name : 'unknown';
}
