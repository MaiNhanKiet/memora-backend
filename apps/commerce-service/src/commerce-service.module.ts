import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import {
  commerceConfig,
  createServiceConfigModule,
  queueRedisConfig,
  validateCommerceEnv,
} from '@app/config';
import { LoggingInterceptor } from '@app/logger';
import { ObservabilityModule } from '@app/observability';
import { HealthModule } from './health/health.module';
import { AfterSalesModule } from './modules/after-sales/after-sales.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { DesignModule } from './modules/design/design.module';
import { FulfillmentModule } from './modules/fulfillment/fulfillment.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { OrderingModule } from './modules/ordering/ordering.module';
import { PersonalizationModule } from './modules/personalization/personalization.module';
import { PricingModule } from './modules/pricing/pricing.module';
import { ProductionModule } from './modules/production/production.module';
import { DatabaseModule } from './persistence/database.module';
import { PrismaModule } from './persistence/prisma/prisma.module';

/**
 * Only the domains that run on the V3 database are loaded. The code of the other ones is in `src/legacy`:
 * it compiles and its tests run, but its tables do not exist in V3. Each V3 step adds its domain here
 * and removes the legacy code nothing needs any more.
 */
@Module({
  imports: [
    createServiceConfigModule({
      validate: validateCommerceEnv,
      load: [commerceConfig, queueRedisConfig],
    }),
    ObservabilityModule,
    DatabaseModule,
    PrismaModule,
    HealthModule,
    CatalogModule,
    PricingModule,
    InventoryModule,
    DesignModule,
    PersonalizationModule,
    OrderingModule,
    ProductionModule,
    FulfillmentModule,
    AfterSalesModule,
  ],
  providers: [
    {
      provide: APP_INTERCEPTOR,
      useClass: LoggingInterceptor,
    },
  ],
})
export class CommerceServiceModule {}
