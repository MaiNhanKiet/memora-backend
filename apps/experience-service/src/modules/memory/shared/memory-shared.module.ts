import { Module } from '@nestjs/common';
import { AssetsModule } from '../../platform/assets/assets.module';
import { CommerceGrpcModule } from '../../shared/commerce-grpc/commerce-grpc.module';
import { MemoryFiles } from './application/memory-files';
import { MEMORY_RINGS } from './application/memory-rings.port';
import { MemoryViews } from './application/memory-views';
import { MEMORY_REPOSITORY } from './application/memory.repository';
import { PinHasher } from './application/pin-hasher';
import { CommerceMemoryRings } from './infrastructure/commerce-memory-rings.adapter';
import { PrismaMemoryRepository } from './infrastructure/prisma-memory.repository';

/** The memories, their files and what Commerce knows about the rings. */
@Module({
  imports: [AssetsModule, CommerceGrpcModule],
  providers: [
    MemoryFiles,
    MemoryViews,
    PinHasher,
    { provide: MEMORY_REPOSITORY, useClass: PrismaMemoryRepository },
    { provide: MEMORY_RINGS, useClass: CommerceMemoryRings },
  ],
  exports: [
    MemoryFiles,
    MemoryViews,
    PinHasher,
    MEMORY_REPOSITORY,
    MEMORY_RINGS,
  ],
})
export class MemorySharedModule {}
