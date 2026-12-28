import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import type { OutboundGrpcConnection } from '@app/common';
import type { CatalogServiceClient } from '@app/contracts';
import { COMMERCE_GRPC } from '../../../shared/commerce-grpc/commerce-grpc.module';
import { callCommerceCatalog } from '../../shared/commerce-catalog-call';
import type {
  ProductionRouteCatalog,
  TemplateVariantInfo,
} from '../application/production-route.repository';

export const RING_TEMPLATE_NOT_FOUND = 'RING_TEMPLATE_NOT_FOUND';

/** Commerce `CatalogService.GetAdminTemplateById` / `ListTemplateVariants`. */
@Injectable()
export class CommerceProductionRouteCatalog
  implements ProductionRouteCatalog, OnModuleInit
{
  private catalog!: CatalogServiceClient;

  constructor(
    @Inject(COMMERCE_GRPC) private readonly commerce: OutboundGrpcConnection,
  ) {}

  onModuleInit(): void {
    this.catalog =
      this.commerce.service<CatalogServiceClient>('CatalogService');
  }

  async assertTemplateExists(
    actor: Parameters<ProductionRouteCatalog['assertTemplateExists']>[0],
    templateId: string,
  ): Promise<void> {
    await callCommerceCatalog(
      this.catalog.getAdminTemplateById(
        { actor, templateId },
        this.commerce.metadata(),
      ),
      RING_TEMPLATE_NOT_FOUND,
    );
  }

  async listVariants(templateId: string): Promise<TemplateVariantInfo[]> {
    const response = await callCommerceCatalog(
      this.catalog.listTemplateVariants(
        { templateId },
        this.commerce.metadata(),
      ),
      RING_TEMPLATE_NOT_FOUND,
    );
    return (response.data ?? []).map(({ id, materialId }) => ({
      id,
      materialId,
    }));
  }
}
