import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ASSET_REPOSITORY } from './application/asset.repository';
import {
  ASSET_STORAGE,
  type AssetStorage,
} from './application/asset-storage.port';
import { AssetUseCases } from './application/asset.use-cases';
import { PrismaAssetRepository } from './infrastructure/prisma-asset.repository';
import {
  S3AssetStorage,
  UnconfiguredAssetStorage,
} from './infrastructure/s3-asset-storage';
import { AssetGrpcController } from './presentation/asset.grpc.controller';

function createAssetStorage(config: ConfigService): AssetStorage {
  const read = (key: string) => config.get<string>(`experience.storage.${key}`);
  const endpoint = read('endpoint');
  const region = read('region');
  const bucket = read('bucket');
  const accessKeyId = read('accessKeyId');
  const secretAccessKey = read('secretAccessKey');
  if (!endpoint || !region || !bucket || !accessKeyId || !secretAccessKey) {
    new Logger('AssetStorage').warn(
      'EXPERIENCE_OBJECT_STORAGE_* is not fully set: file APIs answer 503',
    );
    return new UnconfiguredAssetStorage();
  }
  return new S3AssetStorage({
    endpoint,
    publicEndpoint: read('publicEndpoint'),
    region,
    bucket,
    accessKeyId,
    secretAccessKey,
  });
}

/** `platform.assets`: every file of every domain, by id. */
@Module({
  controllers: [AssetGrpcController],
  providers: [
    AssetUseCases,
    { provide: ASSET_REPOSITORY, useClass: PrismaAssetRepository },
    {
      provide: ASSET_STORAGE,
      inject: [ConfigService],
      useFactory: createAssetStorage,
    },
  ],
  exports: [ASSET_REPOSITORY, ASSET_STORAGE],
})
export class AssetsModule {}
