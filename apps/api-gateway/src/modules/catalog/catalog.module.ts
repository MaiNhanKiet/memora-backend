import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { CatalogBrowseController } from './browse/controllers/catalog-browse.controller';
import {
  CatalogGrpcClient,
  commerceCatalogGrpcClientOptions,
} from './clients/catalog-grpc.client';
import { AdminMaterialsController } from './materials-admin/controllers/admin-materials.controller';
import { AdminRingsController } from './rings-admin/controllers/admin-rings.controller';

@Module({
  imports: [ClientsModule.registerAsync([commerceCatalogGrpcClientOptions()])],
  controllers: [
    CatalogBrowseController,
    AdminRingsController,
    AdminMaterialsController,
  ],
  providers: [CatalogGrpcClient],
})
export class CatalogModule {}
