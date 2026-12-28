import { Module } from '@nestjs/common';
import { CartModule } from './cart/cart.module';
import { StudioModule } from './studio/studio.module';

@Module({ imports: [CartModule, StudioModule] })
export class DesignModule {}
