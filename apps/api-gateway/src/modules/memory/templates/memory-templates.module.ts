import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import {
  experienceMemoryGrpcClientOptions,
  MemoryGrpcClient,
} from '../clients/memory-grpc.client';
import { AdminMemoryTemplatesController } from './controllers/admin-memory-templates.controller';
import { MemoryTemplatesController } from './controllers/memory-templates.controller';

@Module({
  imports: [ClientsModule.registerAsync([experienceMemoryGrpcClientOptions()])],
  controllers: [MemoryTemplatesController, AdminMemoryTemplatesController],
  providers: [MemoryGrpcClient],
  exports: [MemoryGrpcClient],
})
export class MemoryTemplatesModule {}
