import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { PERSONALIZATION_PACKAGE } from '@app/contracts';
import { domainGrpcClientOptions } from '../../common/grpc/domain-grpc';
import {
  OPERATIONS_PERSONALIZATION_GRPC_CLIENT,
  PersonalizationGrpcClient,
} from './clients/personalization-grpc.client';
import { AdminChangeRequestsController } from './change-requests/controllers/admin-change-requests.controller';
import { ChangeRequestsController } from './change-requests/controllers/change-requests.controller';
import { ConsentController } from './consent/controllers/consent.controller';
import { CaptureDeviceBridgeController } from './fingerprint-capture/controllers/capture-device-bridge.controller';
import { FingerprintCaptureController } from './fingerprint-capture/controllers/fingerprint-capture.controller';
import { DesignReviewsController } from './design-reviews/controllers/design-reviews.controller';
import { PlacementController } from './placement/controllers/placement.controller';
import { PoliciesController } from './policies/controllers/policies.controller';
import { SourceRecaptureController } from './sources/controllers/source-recapture.controller';
import { FingerprintArtworkController } from './sources/controllers/fingerprint-artwork.controller';
import { FingerprintFramesController } from './sources/controllers/fingerprint-frames.controller';
import { SoundwaveStylesController } from './sources/controllers/soundwave-styles.controller';
import { SoundwaveUploadController } from './sources/controllers/soundwave-upload.controller';
import { SourcesController } from './sources/controllers/sources.controller';

@Module({
  imports: [
    ClientsModule.registerAsync([
      domainGrpcClientOptions({
        name: OPERATIONS_PERSONALIZATION_GRPC_CLIENT,
        urlConfigKey: 'apiGateway.operationsGrpcUrl',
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
    SourcesController,
    SoundwaveUploadController,
    SoundwaveStylesController,
    FingerprintFramesController,
    FingerprintArtworkController,
    PlacementController,
    DesignReviewsController,
    ChangeRequestsController,
    AdminChangeRequestsController,
    SourceRecaptureController,
  ],
  providers: [PersonalizationGrpcClient],
  exports: [PersonalizationGrpcClient],
})
export class PersonalizationModule {}
