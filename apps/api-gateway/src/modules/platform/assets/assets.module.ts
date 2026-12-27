import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { IamGrpcPermissionResolver } from '../../iam/authorization/iam-grpc-permission.resolver';
import { IamClientsModule } from '../../iam/clients/iam-clients.module';
import {
  experienceAssetGrpcClientOptions,
  PlatformAssetGrpcClient,
} from '../clients/platform-asset-grpc.client';
import { AssetsController } from './controllers/assets.controller';
import { AssetUploadAccessService } from './services/asset-upload-access.service';

@Module({
  imports: [
    IamClientsModule,
    ClientsModule.registerAsync([experienceAssetGrpcClientOptions()]),
  ],
  controllers: [AssetsController],
  providers: [
    PlatformAssetGrpcClient,
    IamGrpcPermissionResolver,
    AssetUploadAccessService,
  ],
})
export class AssetsModule {}
