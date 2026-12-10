import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import {
  apiGatewayConfig,
  createServiceConfigModule,
  validateApiGatewayEnv,
} from '@app/config';
import { LoggingInterceptor } from '@app/logger';
import { ObservabilityModule } from '@app/observability';
import { GatewayThrottlerGuard } from './common/guards/gateway-throttler.guard';
import { ResponseTransformInterceptor } from './common/interceptors/response-transform.interceptor';
import { HealthModule } from './modules/health/health.module';
import { IamModule } from './modules/iam/iam.module';
import { GuestOrderSyncInterceptor } from './modules/iam/guest-identity/interceptors/guest-order-sync.interceptor';
import { CatalogModule } from './modules/catalog/catalog.module';
import { PricingModule } from './modules/pricing/pricing.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { DesignModule } from './modules/design/design.module';
import { OrderingModule } from './modules/ordering/ordering.module';
import { PersonalizationModule } from './modules/personalization/personalization.module';
import { MemoryModule } from './modules/memory/memory.module';
import { PlatformModule } from './modules/platform/platform.module';
import { PlatformAuditInterceptor } from './modules/platform/audit/interceptors/platform-audit.interceptor';
import { ProductionModule } from './modules/production/production.module';
import { FulfillmentModule } from './modules/fulfillment/fulfillment.module';
import { AfterSalesModule } from './modules/after-sales/after-sales.module';

@Module({
  imports: [
    createServiceConfigModule({
      validate: validateApiGatewayEnv,
      load: [apiGatewayConfig],
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        skipIf: () =>
          configService.get<boolean>('apiGateway.throttleDisabled') === true,
        throttlers: [
          {
            name: 'default',
            ttl: 60_000,
            limit: 120,
          },
        ],
      }),
    }),
    ObservabilityModule,
    HealthModule,
    IamModule,
    CatalogModule,
    PricingModule,
    InventoryModule,
    DesignModule,
    OrderingModule,
    PersonalizationModule,
    MemoryModule,
    PlatformModule,
    ProductionModule,
    FulfillmentModule,
    AfterSalesModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: GatewayThrottlerGuard,
    },
    // Platform audit first: it wraps the other interceptors and sees the exception the
    // exception filter receives (plan platform-audit-and-configurations B1).
    {
      provide: APP_INTERCEPTOR,
      useExisting: PlatformAuditInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: LoggingInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: ResponseTransformInterceptor,
    },
    // Innermost: translates the handler error before the audit and logging interceptors
    // see it (plan iam-guest-order-sync 5.2).
    {
      provide: APP_INTERCEPTOR,
      useClass: GuestOrderSyncInterceptor,
    },
  ],
})
export class AppModule {}
