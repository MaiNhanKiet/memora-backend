import { Module } from '@nestjs/common';
import { ClaimsModule } from './claims/claims.module';

import { MaintenanceModule } from './maintenance/maintenance.module';

@Module({ imports: [ClaimsModule, MaintenanceModule] })
export class AfterSalesModule {}
