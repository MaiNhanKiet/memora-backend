import { Module } from '@nestjs/common';
import { CartModule } from './cart/cart.module';
import { QuotesModule } from './quotes/quotes.module';
import { StudioModule } from './studio/studio.module';

@Module({ imports: [CartModule, QuotesModule, StudioModule] })
export class DesignModule {}
