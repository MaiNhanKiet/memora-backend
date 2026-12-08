import {
  Inject,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import type { OutboundGrpcConnection } from '@app/common';
import type { CatalogServiceClient } from '@app/contracts';
import { COMMERCE_GRPC } from '../../../shared/commerce-grpc/commerce-grpc.module';
import { callCommerceCatalog } from '../../shared/commerce-catalog-call';
import type { LaserMaterialCatalog } from '../application/laser-profile.repository';

export const MATERIAL_NOT_FOUND = 'MATERIAL_NOT_FOUND';

/** Commerce `CatalogService.ListMaterials` (ACTIVE materials) -> material exists. */
@Injectable()
export class CommerceLaserMaterialCatalog
  implements LaserMaterialCatalog, OnModuleInit
{
  private catalog!: CatalogServiceClient;

  constructor(
    @Inject(COMMERCE_GRPC) private readonly commerce: OutboundGrpcConnection,
  ) {}

  onModuleInit(): void {
    this.catalog =
      this.commerce.service<CatalogServiceClient>('CatalogService');
  }

  async assertMaterialExists(materialId: string): Promise<void> {
    const response = await callCommerceCatalog(
      this.catalog.listMaterials({}, this.commerce.metadata()),
      MATERIAL_NOT_FOUND,
    );
    if (!(response.data ?? []).some(({ id }) => id === materialId)) {
      throw new NotFoundException(MATERIAL_NOT_FOUND);
    }
  }
}
