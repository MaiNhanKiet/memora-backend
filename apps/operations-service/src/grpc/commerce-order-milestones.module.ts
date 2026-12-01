import { Module } from '@nestjs/common';
import { CommerceOrderMilestonesClient } from './commerce-order-milestones.client';

@Module({
  providers: [CommerceOrderMilestonesClient],
  exports: [CommerceOrderMilestonesClient],
})
export class CommerceOrderMilestonesModule {}
