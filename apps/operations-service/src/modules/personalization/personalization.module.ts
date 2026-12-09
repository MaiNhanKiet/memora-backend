import { Module } from '@nestjs/common';
import { ConsentModule } from './consent/consent.module';
import { FingerprintCaptureModule } from './fingerprint-capture/fingerprint-capture.module';
import { PlacementModule } from './placement/placement.module';
import { PoliciesModule } from './policies/policies.module';
import { SourcesModule } from './sources/sources.module';
import { SoundwaveUploadModule } from './soundwave-upload/soundwave-upload.module';

@Module({
  imports: [
    ConsentModule,
    FingerprintCaptureModule,
    PlacementModule,
    PoliciesModule,
    SourcesModule,
    SoundwaveUploadModule,
  ],
  exports: [PlacementModule],
})
export class PersonalizationModule {}
