import { Module } from '@nestjs/common';
import { AllocationsModule } from './allocations/allocations.module';
import { StockModule } from './stock/stock.module';
import { WorkshopBlanksModule } from './workshop-blanks/workshop-blanks.module';

@Module({ imports: [StockModule, AllocationsModule, WorkshopBlanksModule] })
export class InventoryModule {}
