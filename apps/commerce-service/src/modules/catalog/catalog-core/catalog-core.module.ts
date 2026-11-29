import { Module } from '@nestjs/common';
import { CatalogGrpcController } from './presentation/catalog.grpc.controller';
import { CatalogService } from './application/catalog.service';
import { CatalogMapper } from './application/catalog.mapper';
import { CatalogRepository } from './infrastructure/catalog.repository';
import { PricingCoreModule } from '../../pricing/pricing-core/pricing-core.module';
import { InventoryCoreModule } from '../../inventory/inventory-core/inventory-core.module';

@Module({
  // Pricing and inventory ports for the consultation price-from and availability.
  imports: [PricingCoreModule, InventoryCoreModule],
  controllers: [CatalogGrpcController],
  providers: [CatalogService, CatalogMapper, CatalogRepository],
  exports: [CatalogService, CatalogMapper, CatalogRepository],
})
export class CatalogCoreModule {}
