import { Module } from '@nestjs/common';
import { CommerceGrpcModule } from '../../shared/commerce-grpc/commerce-grpc.module';
import { PrismaModule } from '../../../persistence/prisma/prisma.module';
import { NotificationsModule } from '../notifications/notifications.module';
import {
  ConsultationRateLimiter,
  ConsultationRepository,
  ConversationOwners,
  KnowledgeSources,
  LightragGateway,
  ProductCatalog,
  StoreQuestions,
} from './application/consultation.ports';
import { GrpcProductCatalog } from './infrastructure/commerce-product-catalog.adapter';
import { ConsultationService } from './application/consultation.service';
import { StoreQuestionsUseCases } from './application/store-questions.use-cases';
import {
  CounterStore,
  WindowedConsultationRateLimiter,
} from './infrastructure/consultation-rate-limiter';
import { ConsultationRedis } from './infrastructure/consultation-redis';
import { PrismaConsultationRepository } from './infrastructure/consultation.repository';
import { HttpLightragGateway } from './infrastructure/http-lightrag.gateway';
import { PrismaKnowledgeSources } from './infrastructure/prisma-knowledge-sources';
import { PrismaStoreQuestions } from './infrastructure/prisma-store-questions';
import { RedisConversationOwners } from './infrastructure/redis-conversation-owners';
import { RedisCounterStore } from './infrastructure/redis-counter.store';
import { ConsultationGrpcController } from './presentation/consultation.grpc.controller';
import { StoreQuestionGrpcController } from './presentation/store-question.grpc.controller';

@Module({
  imports: [PrismaModule, CommerceGrpcModule, NotificationsModule],
  controllers: [ConsultationGrpcController, StoreQuestionGrpcController],
  providers: [
    ConsultationService,
    StoreQuestionsUseCases,
    ConsultationRedis,
    { provide: ConversationOwners, useClass: RedisConversationOwners },
    { provide: KnowledgeSources, useClass: PrismaKnowledgeSources },
    { provide: ConsultationRepository, useClass: PrismaConsultationRepository },
    { provide: StoreQuestions, useClass: PrismaStoreQuestions },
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
