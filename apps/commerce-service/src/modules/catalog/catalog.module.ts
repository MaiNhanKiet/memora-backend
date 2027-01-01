import { Module } from '@nestjs/common';
import { DictionariesModule } from './dictionaries/dictionaries.module';
import { GemstonesModule } from './gemstones/gemstones.module';
import { RingsModule } from './rings/rings.module';

@Module({ imports: [DictionariesModule, GemstonesModule, RingsModule] })
export class CatalogModule {}
