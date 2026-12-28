import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { PERSONALIZATION_PACKAGE } from '@app/contracts';
import { domainGrpcClientOptions } from '../../common/grpc/domain-grpc';
import {
  OPERATIONS_PERSONALIZATION_GRPC_CLIENT,
  PersonalizationGrpcClient,
} from './clients/personalization-grpc.client';
import { ConsentController } from './consent/controllers/consent.controller';
import { CaptureDeviceBridgeController } from './fingerprint-capture/controllers/capture-device-bridge.controller';
import { FingerprintCaptureController } from './fingerprint-capture/controllers/fingerprint-capture.controller';
import {
  EngravingGrpcClient,
  engravingGrpcClientOptions,
} from './clients/engraving-grpc.client';
import { EngravingSourcesController } from './engraving-sources/controllers/engraving-sources.controller';
import { PlacementController } from './placement/controllers/placement.controller';
import { PoliciesController } from './policies/controllers/policies.controller';
import { SourceRecaptureController } from './sources/controllers/source-recapture.controller';
import { FingerprintArtworkController } from './sources/controllers/fingerprint-artwork.controller';
import { FingerprintFramesController } from './sources/controllers/fingerprint-frames.controller';
import { SoundwaveStylesController } from './sources/controllers/soundwave-styles.controller';
import { SourcesController } from './sources/controllers/sources.controller';

@Module({
  imports: [
    ClientsModule.registerAsync([
      engravingGrpcClientOptions(),
      domainGrpcClientOptions({
        name: OPERATIONS_PERSONALIZATION_GRPC_CLIENT,
        urlConfigKey: 'apiGateway.commerceGrpcUrl',
        protoPackage: PERSONALIZATION_PACKAGE,
        protoFile: 'personalization/v1/personalization.proto',
        optional: true,
      }),
    ]),
  ],
  controllers: [
    ConsentController,
    PoliciesController,
    FingerprintCaptureController,
    CaptureDeviceBridgeController,
    EngravingSourcesController,
    SourcesController,
    SoundwaveStylesController,
    FingerprintFramesController,
    FingerprintArtworkController,
    PlacementController,
    SourceRecaptureController,
  ],
  providers: [PersonalizationGrpcClient, EngravingGrpcClient],
  exports: [PersonalizationGrpcClient],
})
export class PersonalizationModule {}
