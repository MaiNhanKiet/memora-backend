import { Module } from '@nestjs/common';
import { EngravingSourcesModule } from './engraving-sources/engraving-sources.module';

@Module({ imports: [EngravingSourcesModule] })
export class PersonalizationModule {}
