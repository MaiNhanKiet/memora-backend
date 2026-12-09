import { Module } from '@nestjs/common';
import { CommerceGrpcModule } from '../../shared/commerce-grpc/commerce-grpc.module';
import {
  PRODUCTION_ROUTE_CATALOG,
  PRODUCTION_ROUTE_REPOSITORY,
} from './application/production-route.repository';
import { ProductionRouteUseCases } from './application/production-route.use-cases';
import { CommerceProductionRouteCatalog } from './infrastructure/commerce-production-route-catalog.adapter';
import { PrismaProductionRouteRepository } from './infrastructure/prisma-production-route.repository';
import { ProductionRoutesGrpcController } from './presentation/production-routes.grpc.controller';

@Module({
  imports: [CommerceGrpcModule],
  controllers: [ProductionRoutesGrpcController],
  providers: [
    ProductionRouteUseCases,
    CommerceProductionRouteCatalog,
    {
      provide: PRODUCTION_ROUTE_CATALOG,
      useExisting: CommerceProductionRouteCatalog,
    },
    {
      provide: PRODUCTION_ROUTE_REPOSITORY,
      useClass: PrismaProductionRouteRepository,
    },
  ],
})
export class RoutesModule {}
