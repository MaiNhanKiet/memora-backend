import { Module } from '@nestjs/common';
import { BlanksModule } from './blanks/blanks.module';
import { CartModule } from './cart/cart.module';
import { QuotesModule } from './quotes/quotes.module';
import { StudioModule } from './studio/studio.module';

@Module({ imports: [BlanksModule, CartModule, QuotesModule, StudioModule] })
export class DesignModule {}
