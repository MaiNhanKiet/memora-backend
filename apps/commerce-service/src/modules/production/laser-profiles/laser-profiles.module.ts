import { Module } from '@nestjs/common';
import { CommerceGrpcModule } from '../../shared/commerce-grpc/commerce-grpc.module';
import {
  LASER_MATERIAL_CATALOG,
  LASER_PROFILE_REPOSITORY,
} from './application/laser-profile.repository';
import { LaserProfileUseCases } from './application/laser-profile.use-cases';
import { CommerceLaserMaterialCatalog } from './infrastructure/commerce-laser-material-catalog.adapter';
import { PrismaLaserProfileRepository } from './infrastructure/prisma-laser-profile.repository';
import { LaserProfilesGrpcController } from './presentation/laser-profiles.grpc.controller';

@Module({
  imports: [CommerceGrpcModule],
  controllers: [LaserProfilesGrpcController],
  providers: [
    LaserProfileUseCases,
    CommerceLaserMaterialCatalog,
    {
      provide: LASER_MATERIAL_CATALOG,
      useExisting: CommerceLaserMaterialCatalog,
    },
    {
      provide: LASER_PROFILE_REPOSITORY,
      useClass: PrismaLaserProfileRepository,
    },
  ],
})
export class LaserProfilesModule {}
