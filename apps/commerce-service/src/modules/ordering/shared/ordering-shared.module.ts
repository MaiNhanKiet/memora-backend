import { Module } from '@nestjs/common';
import { RedisModule } from '../../../persistence/redis/redis.module';
import { AddressesModule } from '../../shared/addresses/addresses.module';
import { ExperienceGrpcModule } from '../../shared/experience-grpc/experience-grpc.module';
import { WithdrawnWorkNotices } from '../../shared/ring-production/withdrawn-work-notices';
import { ShortageNotices } from '../../shared/stock-levels/shortage-notices';
import { DeliveryFees } from './application/delivery-fees';
import { DEPOSIT_LINK_STORE } from './application/deposit-link.store';
import { DepositLinks } from './application/deposit-links';
import { ORDER_READER } from './application/order-reader.port';
import { OrderViews } from './application/order-views';
import { PAYMENT_LINKS } from './application/payment-links.port';
import { ROAD_DISTANCES } from './application/road-distances.port';
import { OsrmRoadDistances } from './infrastructure/osrm-road-distances';
import { PayosPaymentLinks } from './infrastructure/payos-payment-links';
import { PrismaOrderReader } from './infrastructure/prisma-order.reader';
import { RedisDepositLinks } from './infrastructure/redis-deposit-links';

/** What placing, paying and showing an order have in common. */
@Module({
  imports: [AddressesModule, ExperienceGrpcModule, RedisModule],
  providers: [
    DeliveryFees,
    DepositLinks,
    OrderViews,
    ShortageNotices,
    WithdrawnWorkNotices,
    { provide: ORDER_READER, useClass: PrismaOrderReader },
    { provide: PAYMENT_LINKS, useClass: PayosPaymentLinks },
    { provide: DEPOSIT_LINK_STORE, useClass: RedisDepositLinks },
    { provide: ROAD_DISTANCES, useClass: OsrmRoadDistances },
  ],
  exports: [
    ExperienceGrpcModule,
    RedisModule,
    DeliveryFees,
    DepositLinks,
    OrderViews,
    ShortageNotices,
    WithdrawnWorkNotices,
    PAYMENT_LINKS,
  ],
})
export class OrderingSharedModule {}
