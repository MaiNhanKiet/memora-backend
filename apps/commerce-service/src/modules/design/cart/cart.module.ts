import { Module } from '@nestjs/common';
import { RedisModule } from '../../../persistence/redis/redis.module';
import { ExperienceGrpcModule } from '../../shared/experience-grpc/experience-grpc.module';
import { CART_MARKET } from '../../shared/cart-rings/cart-market.port';
import { CUSTOMER_CARTS, GUEST_CARTS } from './application/cart.store';
import { CartUseCases } from './application/cart.use-cases';
import { PrismaCartMarketReader } from '../../shared/cart-rings/prisma-cart-market.reader';
import { PrismaCustomerCarts } from './infrastructure/prisma-customer-carts';
import { RedisGuestCarts } from './infrastructure/redis-guest-carts';
import { CartGrpcController } from './presentation/cart.grpc.controller';

/** The cart. It holds no stock, and stores no price: a Custom ring has that of its quote. */
@Module({
  imports: [RedisModule, ExperienceGrpcModule],
  controllers: [CartGrpcController],
  providers: [
    CartUseCases,
    { provide: CUSTOMER_CARTS, useClass: PrismaCustomerCarts },
    { provide: GUEST_CARTS, useClass: RedisGuestCarts },
    { provide: CART_MARKET, useClass: PrismaCartMarketReader },
  ],
})
export class CartModule {}
