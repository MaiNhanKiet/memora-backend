import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { IamGrpcPermissionResolver } from '../iam/authorization/iam-grpc-permission.resolver';
import { IamClientsModule } from '../iam/clients/iam-clients.module';
import { MemoryCardsController } from './cards/controllers/memory-cards.controller';
import {
  MemoryGrpcClient,
  memoryGrpcClientOptions,
} from './clients/memory-grpc.client';
import { RingScanController } from './sharing/controllers/ring-scan.controller';
import { SharedMemoryCardsController } from './sharing/controllers/shared-memory-cards.controller';
import { ManageMemoryTemplatesController } from './templates/controllers/manage-memory-templates.controller';
import { MemoryTemplatesController } from './templates/controllers/memory-templates.controller';

@Module({
  imports: [
    IamClientsModule,
    ClientsModule.registerAsync([memoryGrpcClientOptions()]),
  ],
  controllers: [
    MemoryCardsController,
    MemoryTemplatesController,
    SharedMemoryCardsController,
    RingScanController,
    ManageMemoryTemplatesController,
  ],
  providers: [MemoryGrpcClient, IamGrpcPermissionResolver],
})
export class MemoryModule {}
