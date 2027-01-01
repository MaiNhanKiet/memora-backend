import { Module } from '@nestjs/common';
import { ClaimsCustomerModule } from './claims-customer/claims-customer.module';
import { ClaimsOverdueModule } from './claims-overdue/claims-overdue.module';
import { ClaimsStaffModule } from './claims-staff/claims-staff.module';
import { ServicesModule } from './services/services.module';

@Module({
  imports: [
    ServicesModule,
    ClaimsCustomerModule,
    ClaimsStaffModule,
    ClaimsOverdueModule,
  ],
})
export class AfterSalesModule {}
