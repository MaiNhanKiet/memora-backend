import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientsModule } from '@nestjs/microservices';
import type { QueueRedisEnv } from '@app/config';
import {
  PlatformAuditGrpcClient,
  experiencePlatformAuditGrpcClientOptions,
} from '../clients/platform-audit-grpc.client';
import { AdminAuditController } from './controllers/admin-audit.controller';
import { PlatformAuditInterceptor } from './interceptors/platform-audit.interceptor';
import {
  BullMqPlatformAuditPublisher,
  DisabledPlatformAuditPublisher,
  PLATFORM_AUDIT_PUBLISHER,
  type PlatformAuditPublisher,
} from './queue/platform-audit.publisher';

/**
 * Platform audit: the Admin read route and the capture of every write request (plan B1/B2).
 * The capture interceptor is registered globally in AppModule (first, before logging).
 */
@Module({
  imports: [
    ClientsModule.registerAsync([experiencePlatformAuditGrpcClientOptions()]),
  ],
  controllers: [AdminAuditController],
  providers: [
    PlatformAuditGrpcClient,
    {
      provide: PLATFORM_AUDIT_PUBLISHER,
      inject: [ConfigService],
      useFactory: (config: ConfigService): PlatformAuditPublisher => {
        const queueRedis = config.get<QueueRedisEnv>('apiGateway.queueRedis');
        if (queueRedis === undefined) {
          new Logger('PlatformAudit').warn(
            'QUEUE_REDIS_* is not set: write requests are not audited',
          );
          return new DisabledPlatformAuditPublisher();
        }
        return new BullMqPlatformAuditPublisher(queueRedis);
      },
    },
    PlatformAuditInterceptor,
  ],
  exports: [PlatformAuditGrpcClient, PlatformAuditInterceptor],
})
export class AuditModule {}
