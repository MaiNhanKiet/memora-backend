import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CATALOG_CDN_BASE_URL,
  DEFAULT_CATALOG_CDN_BASE_URL,
} from './application/catalog.mapper';
import { CATALOG_REPOSITORY } from './application/catalog.repository';
import {
  CreateGemstoneOptionUseCase,
  ListGemstoneOptionsUseCase,
  ListGemstoneSlotsUseCase,
  UpdateCompatibilitiesUseCase,
} from './application/gemstone.use-cases';
import {
  CreateMaterialUseCase,
  ListMaterialsUseCase,
  UpdateMaterialUseCase,
} from './application/material.use-cases';
import {
  GetResizePoliciesUseCase,
  UpdateResizePoliciesUseCase,
} from './application/resize-policy.use-cases';
import {
  GetTemplate3DAssetsUseCase,
  GetTemplateByIdUseCase,
  GetTemplateConfigurationOptionsUseCase,
  ListTemplatesUseCase,
} from './application/template-query.use-cases';
import {
  ArchiveTemplateUseCase,
  CreateTemplateUseCase,
  PublishTemplateUseCase,
  UpdateTemplateUseCase,
} from './application/template.use-cases';
import { ValidateConfigurationUseCase } from './application/validate-configuration.use-case';
import {
  CreateVariantUseCase,
  ListTemplateVariantsUseCase,
  UpdateVariantUseCase,
} from './application/variant.use-cases';
import { PrismaCatalogRepository } from './infrastructure/prisma-catalog.repository';
import { HttpTemplateAssetProbe } from './infrastructure/http-template-asset-probe.adapter';
import { TEMPLATE_ASSET_PROBE } from './application/template-asset-probe';
import { CatalogGrpcController } from './presentation/catalog.grpc.controller';
import {
  GetTemplateEngravingSpecUseCase,
  SearchTemplatesForAdviceUseCase,
} from './application/consultation-advice.use-cases';
import { PricingCoreModule } from '../../pricing/pricing-core/pricing-core.module';
import { InventoryCoreModule } from '../../inventory/inventory-core/inventory-core.module';

@Module({
  // Pricing and inventory ports for the consultation price-from and availability.
  imports: [PricingCoreModule, InventoryCoreModule],
  controllers: [CatalogGrpcController],
  providers: [
    ListTemplatesUseCase,
    GetTemplateByIdUseCase,
    GetTemplateConfigurationOptionsUseCase,
    GetTemplate3DAssetsUseCase,
    CreateTemplateUseCase,
    UpdateTemplateUseCase,
    PublishTemplateUseCase,
    ArchiveTemplateUseCase,
    ListMaterialsUseCase,
    CreateMaterialUseCase,
    UpdateMaterialUseCase,
    ListTemplateVariantsUseCase,
    CreateVariantUseCase,
    UpdateVariantUseCase,
    ListGemstoneOptionsUseCase,
    ListGemstoneSlotsUseCase,
    CreateGemstoneOptionUseCase,
    UpdateCompatibilitiesUseCase,
    GetResizePoliciesUseCase,
    UpdateResizePoliciesUseCase,
    ValidateConfigurationUseCase,
    SearchTemplatesForAdviceUseCase,
    GetTemplateEngravingSpecUseCase,
    {
      provide: CATALOG_CDN_BASE_URL,
      inject: [ConfigService],
      useFactory: (configService: ConfigService): string =>
        configService.get<string>('commerce.catalogCdnBaseUrl') ??
        DEFAULT_CATALOG_CDN_BASE_URL,
    },
    { provide: CATALOG_REPOSITORY, useClass: PrismaCatalogRepository },
    { provide: TEMPLATE_ASSET_PROBE, useClass: HttpTemplateAssetProbe },
  ],
  exports: [CATALOG_REPOSITORY],
})
export class CatalogCoreModule {}
