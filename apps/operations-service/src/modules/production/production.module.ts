import { Module } from '@nestjs/common';
import { FinalQcModule } from './final-qc/final-qc.module';
import { LocksModule } from './locks/locks.module';
import { WorkOrdersModule } from './work-orders/work-orders.module';

@Module({ imports: [FinalQcModule, LocksModule, WorkOrdersModule] })
export class ProductionModule {}
