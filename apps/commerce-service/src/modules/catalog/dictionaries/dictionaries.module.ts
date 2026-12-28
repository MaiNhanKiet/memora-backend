import { Module } from '@nestjs/common';
import { DICTIONARY_REPOSITORY } from './application/dictionary.repository';
import { DictionaryUseCases } from './application/dictionary.use-cases';
import { PrismaDictionaryRepository } from './infrastructure/prisma-dictionary.repository';
import { DictionaryGrpcController } from './presentation/dictionary.grpc.controller';

/** `catalog.materials`, `catalog.ring_sizes` and `catalog.gemstone_types`. */
@Module({
  controllers: [DictionaryGrpcController],
  providers: [
    DictionaryUseCases,
    { provide: DICTIONARY_REPOSITORY, useClass: PrismaDictionaryRepository },
  ],
})
export class DictionariesModule {}
