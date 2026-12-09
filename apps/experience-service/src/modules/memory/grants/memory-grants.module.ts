import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../persistence/prisma/prisma.module';
import { IamGrpcModule } from '../../shared/iam-grpc/iam-grpc.module';
import { NotificationsModule } from '../../platform/notifications/notifications.module';
import { MemoryCardsModule } from '../cards/memory-cards.module';
import { MemoryContentsModule } from '../contents/memory-contents.module';
import { MemoryPinUnlockModule } from '../shared/pin-unlock/memory-pin-unlock.module';
import { MemoryTemplatesModule } from '../templates/memory-templates.module';
import { MEMORY_ACCOUNT_EMAIL } from './application/memory-account-email.port';
import {
  ClaimInvitationUseCase,
  SharedCardAccessUseCase,
} from './application/memory-grant-account.use-cases';
import { MEMORY_GRANT_REPOSITORY } from './application/memory-grant.repository';
import {
  CreateAccessGrantUseCase,
  GetMemoryBySessionUseCase,
  ListAccessGrantsUseCase,
  RedeemInvitationUseCase,
  RevokeAccessGrantUseCase,
} from './application/memory-grant.use-cases';
import { IamMemoryAccountEmail } from './infrastructure/iam-memory-account-email.adapter';
import { PrismaMemoryGrantRepository } from './infrastructure/prisma-memory-grant.repository';
import { MemoryGrantGrpcController } from './presentation/memory-grant.grpc.controller';

@Module({
  imports: [
    PrismaModule,
    MemoryCardsModule,
    MemoryContentsModule,
    MemoryPinUnlockModule,
    NotificationsModule,
    IamGrpcModule,
    MemoryTemplatesModule,
  ],
  controllers: [MemoryGrantGrpcController],
  providers: [
    {
      provide: MEMORY_GRANT_REPOSITORY,
      useClass: PrismaMemoryGrantRepository,
    },
    CreateAccessGrantUseCase,
    ListAccessGrantsUseCase,
    RevokeAccessGrantUseCase,
    RedeemInvitationUseCase,
    GetMemoryBySessionUseCase,
    { provide: MEMORY_ACCOUNT_EMAIL, useClass: IamMemoryAccountEmail },
    ClaimInvitationUseCase,
    SharedCardAccessUseCase,
  ],
  exports: [MEMORY_GRANT_REPOSITORY],
})
export class MemoryGrantsModule {}
