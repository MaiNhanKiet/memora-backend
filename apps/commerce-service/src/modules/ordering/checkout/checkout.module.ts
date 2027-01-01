import { Module } from '@nestjs/common';
import { CART_MARKET } from '../../shared/cart-rings/cart-market.port';
import { PrismaCartMarketReader } from '../../shared/cart-rings/prisma-cart-market.reader';
import { SoundWaves } from '../../shared/engraving-sources/sound-waves';
import { ProcessingWorker } from '../../shared/processing-worker/processing-worker';
import { OrderingSharedModule } from '../shared/ordering-shared.module';
import { ARTWORK_FILES } from './application/artwork-files.port';
import { AssessCheckout } from './application/assess-checkout';
import { ChosenLinesReader } from './application/chosen-lines';
import { CHECKOUT_REPOSITORY } from './application/checkout.repository';
import { CheckoutUseCases } from './application/checkout.use-cases';
import { EngravingDrawings } from './application/engraving-drawings';
import { ExperienceArtworkFiles } from './infrastructure/experience-artwork-files';
import { PrismaCheckoutRepository } from './infrastructure/prisma-checkout.repository';
import { CheckoutGrpcController } from './presentation/checkout.grpc.controller';

/** From chosen cart items, or one ring that is bought now, to an order that waits for its deposit. */
@Module({
  imports: [OrderingSharedModule],
  controllers: [CheckoutGrpcController],
  providers: [
    CheckoutUseCases,
    AssessCheckout,
    ChosenLinesReader,
    EngravingDrawings,
    SoundWaves,
    ProcessingWorker,
    { provide: CHECKOUT_REPOSITORY, useClass: PrismaCheckoutRepository },
    { provide: CART_MARKET, useClass: PrismaCartMarketReader },
    { provide: ARTWORK_FILES, useClass: ExperienceArtworkFiles },
  ],
})
export class CheckoutModule {}
