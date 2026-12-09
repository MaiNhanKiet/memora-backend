import { Module } from '@nestjs/common';
import { ClaimSlaModule } from './claim-sla/claim-sla.module';
import { ClaimsModule } from './claims/claims.module';

import { MaintenanceModule } from './maintenance/maintenance.module';

@Module({ imports: [ClaimsModule, ClaimSlaModule, MaintenanceModule] })
export class AfterSalesModule {}
