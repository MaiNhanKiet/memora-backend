import { Module } from '@nestjs/common';
import { RedisModule } from '../../../persistence/redis/redis.module';
import { AddressesModule } from '../../shared/addresses/addresses.module';
import { ExperienceGrpcModule } from '../../shared/experience-grpc/experience-grpc.module';
import { WithdrawnWorkNotices } from '../../shared/ring-production/withdrawn-work-notices';
import { ShortageNotices } from '../../shared/stock-levels/shortage-notices';
import { DeliveryFees } from './application/delivery-fees';
import { OPEN_PAYMENTS } from './application/open-payments.port';
import { ORDER_READER } from './application/order-reader.port';
import { OrderViews } from './application/order-views';
import { PAYMENT_CLAIMS } from './application/payment-claims.port';
import { PAYMENT_LINKS } from './application/payment-links.port';
import { PAYMENT_QR_STORE } from './application/payment-qr.store';
import { PaymentQrs } from './application/payment-qrs';
import { ROAD_DISTANCES } from './application/road-distances.port';
import { OsrmRoadDistances } from './infrastructure/osrm-road-distances';
import { PayosPaymentLinks } from './infrastructure/payos-payment-links';
import { PrismaOpenPayments } from './infrastructure/prisma-open-payments';
import { PrismaOrderReader } from './infrastructure/prisma-order.reader';
import { RedisPaymentClaims } from './infrastructure/redis-payment-claims';
import { RedisPaymentQrs } from './infrastructure/redis-payment-qrs';

/** What placing, paying and showing an order have in common. */
@Module({
  imports: [AddressesModule, ExperienceGrpcModule, RedisModule],
  providers: [
    DeliveryFees,
    OrderViews,
    PaymentQrs,
    ShortageNotices,
    WithdrawnWorkNotices,
    { provide: ORDER_READER, useClass: PrismaOrderReader },
    { provide: PAYMENT_LINKS, useClass: PayosPaymentLinks },
    { provide: PAYMENT_QR_STORE, useClass: RedisPaymentQrs },
    { provide: PAYMENT_CLAIMS, useClass: RedisPaymentClaims },
    { provide: OPEN_PAYMENTS, useClass: PrismaOpenPayments },
    { provide: ROAD_DISTANCES, useClass: OsrmRoadDistances },
  ],
  exports: [
    ExperienceGrpcModule,
    RedisModule,
    DeliveryFees,
    OrderViews,
    PaymentQrs,
    ShortageNotices,
    WithdrawnWorkNotices,
    PAYMENT_CLAIMS,
    PAYMENT_LINKS,
  ],
})
export class OrderingSharedModule {}
