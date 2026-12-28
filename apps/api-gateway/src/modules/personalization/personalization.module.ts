import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import {
  EngravingGrpcClient,
  engravingGrpcClientOptions,
} from './clients/engraving-grpc.client';
import {
  PrintCaptureGrpcClient,
  printCaptureGrpcClientOptions,
} from './clients/print-capture-grpc.client';
import {
  RingEngravingGrpcClient,
  ringEngravingGrpcClientOptions,
} from './clients/ring-engraving-grpc.client';
import { EngravingSourcesController } from './engraving-sources/controllers/engraving-sources.controller';
import { CaptureDeviceBridgeController } from './fingerprint-capture/controllers/capture-device-bridge.controller';
import { FingerprintCaptureController } from './fingerprint-capture/controllers/fingerprint-capture.controller';
import { PoliciesController } from './policies/controllers/policies.controller';
import { RingEngravingsController } from './ring-engravings/controllers/ring-engravings.controller';
import { FingerprintFramesController } from './sources/controllers/fingerprint-frames.controller';
import { SoundwaveStylesController } from './sources/controllers/soundwave-styles.controller';

@Module({
  imports: [
    ClientsModule.registerAsync([
      engravingGrpcClientOptions(),
      printCaptureGrpcClientOptions(),
      ringEngravingGrpcClientOptions(),
    ]),
  ],
  controllers: [
    PoliciesController,
    FingerprintCaptureController,
    CaptureDeviceBridgeController,
    EngravingSourcesController,
    RingEngravingsController,
    SoundwaveStylesController,
    FingerprintFramesController,
  ],
  providers: [
    EngravingGrpcClient,
    PrintCaptureGrpcClient,
    RingEngravingGrpcClient,
  ],
})
export class PersonalizationModule {}
