import { Module } from '@nestjs/common';
import { SoundWaves } from '../../shared/engraving-sources/sound-waves';
import { ExperienceGrpcModule } from '../../shared/experience-grpc/experience-grpc.module';
import { CustomRingEstimates } from '../../shared/price-book/custom-ring-estimates';
import { ProcessingWorker } from '../../shared/processing-worker/processing-worker';
import { STUDIO_CATALOG } from '../shared/application/studio-catalog.port';
import { PrismaStudioCatalogReader } from '../shared/infrastructure/prisma-studio-catalog.reader';
import { CustomerQuotesUseCases } from './application/customer-quotes.use-cases';
import { OVERDUE_QUOTES } from './application/overdue-quotes.port';
import { QUOTE_MARKET } from './application/quote-market.port';
import { QuoteNotices } from './application/quote-notices';
import { QuotePrices } from './application/quote-prices';
import { QuotePricingUseCases } from './application/quote-pricing.use-cases';
import { QuoteRenewalUseCase } from './application/quote-renewal.use-case';
import { QuoteReviewUseCases } from './application/quote-review.use-cases';
import { QuoteViews } from './application/quote-views';
import { QuoteWaveUseCase } from './application/quote-wave.use-case';
import { QUOTE_REPOSITORY } from './application/quote.repository';
import { TellOverdueQuotesUseCase } from './application/tell-overdue-quotes.use-case';
import { PrismaOverdueQuotes } from './infrastructure/prisma-overdue-quotes';
import { PrismaQuoteMarketReader } from './infrastructure/prisma-quote-market.reader';
import { PrismaQuoteRepository } from './infrastructure/prisma-quote.repository';
import { TellOverdueQuotesTimer } from './infrastructure/tell-overdue-quotes.timer';
import { QuoteGrpcController } from './presentation/quote.grpc.controller';

/** The price of a Custom ring: request, review by a Jeweler, quote by a Manager, answer. */
@Module({
  imports: [ExperienceGrpcModule],
  controllers: [QuoteGrpcController],
  providers: [
    CustomerQuotesUseCases,
    QuoteReviewUseCases,
    QuotePricingUseCases,
    QuoteRenewalUseCase,
    QuoteWaveUseCase,
    TellOverdueQuotesUseCase,
    TellOverdueQuotesTimer,
    QuotePrices,
    QuoteViews,
    QuoteNotices,
    SoundWaves,
    ProcessingWorker,
    CustomRingEstimates,
    { provide: QUOTE_REPOSITORY, useClass: PrismaQuoteRepository },
    { provide: OVERDUE_QUOTES, useClass: PrismaOverdueQuotes },
    { provide: QUOTE_MARKET, useClass: PrismaQuoteMarketReader },
    { provide: STUDIO_CATALOG, useClass: PrismaStudioCatalogReader },
  ],
})
export class QuotesModule {}
