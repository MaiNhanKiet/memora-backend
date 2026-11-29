import { Module } from '@nestjs/common';
import { FinalQcModule } from './final-qc/final-qc.module';

@Module({ imports: [FinalQcModule] })
export class ProductionModule {}
