import { Module } from '@nestjs/common';
import { CommerceGrpcModule } from '../../shared/commerce-grpc/commerce-grpc.module';
import { PrismaModule } from '../../../persistence/prisma/prisma.module';
import {
  ConsultationRateLimiter,
  ConsultationRepository,
  ConversationOwners,
  KnowledgeSources,
  LightragGateway,
  ProductCatalog,
} from './application/consultation.ports';
import { GrpcProductCatalog } from './infrastructure/commerce-product-catalog.adapter';
import { ConsultationService } from './application/consultation.service';
import {
  CounterStore,
  WindowedConsultationRateLimiter,
} from './infrastructure/consultation-rate-limiter';
import { ConsultationRedis } from './infrastructure/consultation-redis';
import { PrismaConsultationRepository } from './infrastructure/consultation.repository';
import { HttpLightragGateway } from './infrastructure/http-lightrag.gateway';
import { PrismaKnowledgeSources } from './infrastructure/prisma-knowledge-sources';
import { RedisConversationOwners } from './infrastructure/redis-conversation-owners';
import { RedisCounterStore } from './infrastructure/redis-counter.store';
import { ConsultationGrpcController } from './presentation/consultation.grpc.controller';

@Module({
  imports: [PrismaModule, CommerceGrpcModule],
  controllers: [ConsultationGrpcController],
  providers: [
    ConsultationService,
    ConsultationRedis,
    { provide: ConversationOwners, useClass: RedisConversationOwners },
    { provide: KnowledgeSources, useClass: PrismaKnowledgeSources },
    { provide: ConsultationRepository, useClass: PrismaConsultationRepository },
    { provide: LightragGateway, useClass: HttpLightragGateway },
    { provide: ProductCatalog, useClass: GrpcProductCatalog },
    { provide: CounterStore, useClass: RedisCounterStore },
    {
      provide: ConsultationRateLimiter,
      useClass: WindowedConsultationRateLimiter,
    },
  ],
})
export class ConsultationModule {}
