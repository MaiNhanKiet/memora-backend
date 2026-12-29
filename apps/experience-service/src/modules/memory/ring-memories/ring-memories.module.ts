import { Module } from '@nestjs/common';
import { RING_MEMORIES_REPOSITORY } from './application/ring-memories.repository';
import { RingMemoriesUseCases } from './application/ring-memories.use-cases';
import { PrismaRingMemoriesRepository } from './infrastructure/prisma-ring-memories.repository';
import { RingMemoryGrpcController } from './presentation/ring-memory.grpc.controller';

@Module({
  controllers: [RingMemoryGrpcController],
  providers: [
    RingMemoriesUseCases,
    {
      provide: RING_MEMORIES_REPOSITORY,
      useClass: PrismaRingMemoriesRepository,
    },
  ],
})
export class RingMemoriesModule {}
