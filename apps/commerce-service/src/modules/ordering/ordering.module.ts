import { Module } from '@nestjs/common';
import { DataSubjectExportModule } from './data-subject-export/data-subject-export.module';
import { OrderingCoreModule } from './ordering-core/ordering-core.module';

@Module({
  imports: [OrderingCoreModule, DataSubjectExportModule],
  exports: [OrderingCoreModule],
})
export class OrderingModule {}
