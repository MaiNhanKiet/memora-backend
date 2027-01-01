import { Module } from '@nestjs/common';
import { MemorySharedModule } from '../shared/memory-shared.module';
import { MemoryTemplatesModule } from '../templates/memory-templates.module';
import { ListActiveTemplatesUseCase } from './application/list-active-templates.use-case';
import { MemoryCardsUseCases } from './application/memory-cards.use-cases';
import { MemoryContentUseCases } from './application/memory-content.use-cases';
import { OwnMemories } from './application/own-memories';
import { MemoryGrpcController } from './presentation/memory.grpc.controller';

/** The memories as the buyer of the rings has them. */
@Module({
  imports: [MemorySharedModule, MemoryTemplatesModule],
  controllers: [MemoryGrpcController],
  providers: [
    OwnMemories,
    MemoryCardsUseCases,
    MemoryContentUseCases,
    ListActiveTemplatesUseCase,
  ],
})
export class MemoryCardsModule {}
