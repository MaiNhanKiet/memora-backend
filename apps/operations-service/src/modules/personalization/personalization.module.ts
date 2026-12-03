import { Module } from '@nestjs/common';
import { ConsentModule } from './consent/consent.module';
import { FingerprintCaptureModule } from './fingerprint-capture/fingerprint-capture.module';
import { PlacementModule } from './placement/placement.module';
import { SourcesModule } from './sources/sources.module';
import { SoundwaveUploadModule } from './soundwave-upload/soundwave-upload.module';

@Module({
  imports: [
    ConsentModule,
    FingerprintCaptureModule,
    PlacementModule,
    SourcesModule,
    SoundwaveUploadModule,
  ],
})
export class PersonalizationModule {}
