import { Module } from '@nestjs/common';
import { JewelerWorkModule } from './jeweler-work/jeweler-work.module';
import { QualityChecksModule } from './quality-checks/quality-checks.module';
import { WorkOrdersModule } from './work-orders/work-orders.module';

@Module({ imports: [WorkOrdersModule, JewelerWorkModule, QualityChecksModule] })
export class ProductionModule {}
