import { Module } from '@nestjs/common';
import { EngravingSourcesModule } from './engraving-sources/engraving-sources.module';
import { FingerprintCaptureModule } from './fingerprint-capture/fingerprint-capture.module';
import { RingEngravingsModule } from './ring-engravings/ring-engravings.module';

@Module({
  imports: [
    EngravingSourcesModule,
    FingerprintCaptureModule,
    RingEngravingsModule,
  ],
})
export class PersonalizationModule {}
