import { Module } from '@nestjs/common';
import { ExperienceGrpcModule } from '../../shared/experience-grpc/experience-grpc.module';
import { CustomRingEstimates } from '../../shared/price-book/custom-ring-estimates';
import { DESIGN_REPOSITORY } from './application/design.repository';
import { DesignUseCases } from './application/design.use-cases';
import { EstimateUseCase } from './application/estimate.use-case';
import { STUDIO_CATALOG } from '../shared/application/studio-catalog.port';
import { PrismaDesignRepository } from './infrastructure/prisma-design.repository';
import { PrismaStudioCatalogReader } from '../shared/infrastructure/prisma-studio-catalog.reader';
import { DesignGrpcController } from './presentation/design.grpc.controller';

/** The saved designs of a customer, and what a Custom ring costs from. */
@Module({
  imports: [ExperienceGrpcModule],
  controllers: [DesignGrpcController],
  providers: [
    DesignUseCases,
    EstimateUseCase,
    CustomRingEstimates,
    { provide: DESIGN_REPOSITORY, useClass: PrismaDesignRepository },
    { provide: STUDIO_CATALOG, useClass: PrismaStudioCatalogReader },
  ],
})
export class StudioModule {}
