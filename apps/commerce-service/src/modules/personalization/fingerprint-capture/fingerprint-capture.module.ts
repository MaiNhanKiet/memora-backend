import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RedisModule } from '../../../persistence/redis/redis.module';
import { PersonalizationSharedModule } from '../shared/personalization-shared.module';
import { AttemptImages } from './application/attempt-images';
import {
  CAPTURE_CONFIG,
  type CaptureConfig,
} from './application/capture-config';
import { CaptureDeviceUseCases } from './application/capture-device.use-cases';
import { CaptureSessionUseCases } from './application/capture-session.use-cases';
import { CAPTURE_SESSIONS } from './application/capture-sessions.port';
import { CompleteCaptureUseCase } from './application/complete-capture.use-case';
import {
  DEVICE_CHANNEL,
  DEVICE_OUTBOX,
  DEVICE_SOURCE,
} from './application/device-channel.port';
import { DeviceInbound } from './application/device-inbound';
import { DEVICE_PRESENCES } from './application/device-presences.port';
import { PRINT_ORDERS } from './application/print-orders.port';
import { RecordAttemptUseCase } from './application/record-attempt.use-case';
import { DeviceChannels } from './infrastructure/device-channels';
import { LostImageTimer } from './infrastructure/lost-image.timer';
import { MqttLink } from './infrastructure/mqtt-link';
import { PrismaPrintOrders } from './infrastructure/prisma-print-orders';
import { RedisCaptureSessions } from './infrastructure/redis-capture-sessions';
import { RedisDeviceOutbox } from './infrastructure/redis-device-outbox';
import { RedisDevicePresences } from './infrastructure/redis-device-presences';
import { DeviceMqttListener } from './presentation/device-mqtt.listener';
import { PrintCaptureGrpcController } from './presentation/print-capture.grpc.controller';

/** Fingerprints taken in the store, with the device there. */
@Module({
  imports: [PersonalizationSharedModule, RedisModule],
  controllers: [PrintCaptureGrpcController],
  providers: [
    CaptureSessionUseCases,
    CompleteCaptureUseCase,
    CaptureDeviceUseCases,
    DeviceInbound,
    RecordAttemptUseCase,
    AttemptImages,
    LostImageTimer,
    DeviceMqttListener,
    MqttLink,
    {
      provide: CAPTURE_CONFIG,
      inject: [ConfigService],
      useFactory: (config: ConfigService): CaptureConfig => {
        const labels = config.getOrThrow<Record<string, string>>(
          'commerce.captureDeviceLabels',
        );
        return {
          sessionMs:
            config.getOrThrow<number>('commerce.captureSessionTtlSeconds') *
            1000,
          qualityThreshold: config.getOrThrow(
            'commerce.captureQualityThreshold',
          ),
          devices: config
            .getOrThrow<string[]>('commerce.captureDeviceCodes')
            .map((deviceCode) => ({
              deviceCode,
              label: labels[deviceCode] ?? deviceCode,
            })),
          consentVersion: config.getOrThrow('commerce.consentPolicyVersion'),
        };
      },
    },
    { provide: CAPTURE_SESSIONS, useClass: RedisCaptureSessions },
    { provide: PRINT_ORDERS, useClass: PrismaPrintOrders },
    { provide: DEVICE_CHANNEL, useClass: DeviceChannels },
    { provide: DEVICE_SOURCE, useExisting: MqttLink },
    { provide: DEVICE_OUTBOX, useClass: RedisDeviceOutbox },
    { provide: DEVICE_PRESENCES, useClass: RedisDevicePresences },
  ],
})
export class FingerprintCaptureModule {}
