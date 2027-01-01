import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  CATALOG_ADMIN_SERVICE_NAME,
  CATALOG_BROWSE_SERVICE_NAME,
  type CatalogGemstoneType,
  type CatalogGemstoneTypeCreateRequest,
  type CatalogGemstoneTypeUpdateRequest,
  type CatalogMaterial,
  type CatalogMaterialCreateRequest,
  type CatalogMaterialUpdateRequest,
  type CatalogRingSize,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { DictionaryUseCases } from '../application/dictionary.use-cases';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class DictionaryGrpcController {
  constructor(private readonly dictionaries: DictionaryUseCases) {}

  @GrpcMethod(CATALOG_BROWSE_SERVICE_NAME, 'ListMaterials')
  listMaterials(): Promise<{ data: CatalogMaterial[] }> {
    return this.dictionaries.listMaterials('PUBLIC');
  }

  @GrpcMethod(CATALOG_BROWSE_SERVICE_NAME, 'ListRingSizes')
  listRingSizes(): Promise<{ data: CatalogRingSize[] }> {
    return this.dictionaries.listRingSizes();
  }

  @GrpcMethod(CATALOG_ADMIN_SERVICE_NAME, 'ListMaterials')
  listAllMaterials(): Promise<{ data: CatalogMaterial[] }> {
    return this.dictionaries.listMaterials('ADMIN');
  }

  @GrpcMethod(CATALOG_ADMIN_SERVICE_NAME, 'CreateMaterial')
  createMaterial(
    request: CatalogMaterialCreateRequest,
  ): Promise<CatalogMaterial> {
    return this.dictionaries.createMaterial(request);
  }

  @GrpcMethod(CATALOG_ADMIN_SERVICE_NAME, 'UpdateMaterial')
  updateMaterial(
    request: CatalogMaterialUpdateRequest,
  ): Promise<CatalogMaterial> {
    return this.dictionaries.updateMaterial(request);
  }

  @GrpcMethod(CATALOG_ADMIN_SERVICE_NAME, 'ListGemstoneTypes')
  listGemstoneTypes(): Promise<{ data: CatalogGemstoneType[] }> {
    return this.dictionaries.listGemstoneTypes();
  }

  @GrpcMethod(CATALOG_ADMIN_SERVICE_NAME, 'CreateGemstoneType')
  createGemstoneType(
    request: CatalogGemstoneTypeCreateRequest,
  ): Promise<CatalogGemstoneType> {
    return this.dictionaries.createGemstoneType(request);
  }

  @GrpcMethod(CATALOG_ADMIN_SERVICE_NAME, 'UpdateGemstoneType')
  updateGemstoneType(
    request: CatalogGemstoneTypeUpdateRequest,
  ): Promise<CatalogGemstoneType> {
    return this.dictionaries.updateGemstoneType(request);
  }
}
