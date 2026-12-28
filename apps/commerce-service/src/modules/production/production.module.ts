import { Module } from '@nestjs/common';
import { FinalQcModule } from './final-qc/final-qc.module';
import { JewelerSkillsModule } from './jeweler-skills/jeweler-skills.module';
import { ProductionInsightsModule } from './insights/insights.module';
import { LaserProfilesModule } from './laser-profiles/laser-profiles.module';
import { LocksModule } from './locks/locks.module';
import { RoutesModule } from './routes/routes.module';
import { WorkOrdersModule } from './work-orders/work-orders.module';

@Module({
  imports: [
    FinalQcModule,
    JewelerSkillsModule,
    LocksModule,
    ProductionInsightsModule,
    LaserProfilesModule,
    RoutesModule,
    WorkOrdersModule,
  ],
})
export class ProductionModule {}
