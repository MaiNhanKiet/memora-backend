import { Module } from '@nestjs/common';
import { ArTargetModule } from './ar-target/ar-target.module';
import { ConsentModule } from './consent/consent.module';
import { PersonalizationDataRightsModule } from './data-rights/personalization-data-rights.module';
import { FingerprintCaptureModule } from './fingerprint-capture/fingerprint-capture.module';
import { PlacementModule } from './placement/placement.module';
import { PoliciesModule } from './policies/policies.module';
import { SourcesModule } from './sources/sources.module';
import { SoundwaveUploadModule } from './soundwave-upload/soundwave-upload.module';
import { SourceRetentionModule } from './source-retention/source-retention.module';

@Module({
  imports: [
    ArTargetModule,
    ConsentModule,
    PersonalizationDataRightsModule,
    FingerprintCaptureModule,
    PlacementModule,
    PoliciesModule,
    SourcesModule,
    SoundwaveUploadModule,
    SourceRetentionModule,
  ],
  exports: [PlacementModule, ArTargetModule],
})
export class PersonalizationModule {}
