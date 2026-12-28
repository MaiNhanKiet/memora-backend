import { Module } from '@nestjs/common';
import { DatabaseModule } from '../persistence/database.module';
import { GrpcHealthController } from './grpc-health.controller';
import { CommerceReadinessService } from './readiness.service';

@Module({
  imports: [DatabaseModule],
  controllers: [GrpcHealthController],
  providers: [CommerceReadinessService],
  exports: [CommerceReadinessService],
})
export class HealthModule {}
