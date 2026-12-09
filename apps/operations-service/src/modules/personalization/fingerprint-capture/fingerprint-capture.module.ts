import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ObjectStorageModule } from '../shared/object-storage/object-storage.module';
import { SourceProcessingModule } from '../shared/source-processing/source-processing.module';
import { OrderContextModule } from '../shared/order-context/order-context.module';
import {
  CAPTURE_DEVICE_GATEWAY,
  CAPTURE_MESSAGE_SOURCE,
} from './application/capture-device.gateway';
import {
  CAPTURE_CONFIG,
  type CaptureConfig,
} from './application/capture.config';
import { CAPTURE_REPOSITORY } from './application/capture.repository';
import { CancelCaptureSessionsOnConsentRevokedUseCase } from './application/cancel-capture-sessions-on-consent-revoked.use-case';
import { CAPTURE_SESSIONS_ON_CONSENT_REVOKED } from '../consent/application/capture-sessions-on-consent-revoked.port';
import { CloseCaptureSessionUseCase } from './application/close-capture-session.use-case';
import { CompleteCaptureSessionUseCase } from './application/complete-capture-session.use-case';
import { CreateCaptureSessionUseCase } from './application/create-capture-session.use-case';
import { GetCaptureAttemptImageUseCase } from './application/get-capture-attempt-image.use-case';
import { GetCaptureSessionUseCase } from './application/get-capture-session.use-case';
import { ListOrderCaptureSessionsUseCase } from './application/list-order-capture-sessions.use-case';
import { HandleDeviceHelloUseCase } from './application/handle-device-hello.use-case';
import { NextCaptureAttemptUseCase } from './application/next-capture-attempt.use-case';
import { RejectCaptureAttemptUseCase } from './application/reject-capture-attempt.use-case';
import { RecordCaptureAttemptUseCase } from './application/record-capture-attempt.use-case';
import {
  MqttCaptureDeviceGateway,
  type MqttSettings,
} from './infrastructure/mqtt-capture-device.gateway';
import { PrismaCaptureRepository } from './infrastructure/prisma-capture.repository';
import { CaptureDeviceBridgeUseCase } from './application/capture-device-bridge.use-case';
import { CaptureDeviceInbound } from './application/capture-device-inbound';
import { CaptureCommandLog } from './application/capture-command-log';
import { CAPTURE_DEVICE_OUTBOX } from './application/capture-device-outbox';
import { PullDeviceMessagesUseCase } from './application/pull-device-messages.use-case';
import { CAPTURE_DEVICE_PRESENCE_STORE } from './application/capture-device-presence';
import { CaptureDevicePresenceTracker } from './application/capture-device-presence-tracker';
import { ListCaptureDevicesUseCase } from './application/list-capture-devices.use-case';
import { PrismaCaptureDevicePresence } from './infrastructure/prisma-capture-device-presence';
import { CompositeCaptureDeviceGateway } from './infrastructure/composite-capture-device.gateway';
import { OutboxCaptureDeviceGateway } from './infrastructure/outbox-capture-device.gateway';
import { PrismaCaptureDeviceOutbox } from './infrastructure/prisma-capture-device-outbox';
import { CAPTURE_SESSION_LOCK } from './application/capture-session-lock';
import { PrismaCaptureSessionLock } from './infrastructure/prisma-capture-session-lock';
import { CaptureGrpcController } from './presentation/grpc/capture.grpc.controller';
import { CaptureMqttListener } from './presentation/mqtt/capture-mqtt.listener';

@Module({
  imports: [OrderContextModule, ObjectStorageModule, SourceProcessingModule],
  controllers: [CaptureGrpcController],
  providers: [
    CreateCaptureSessionUseCase,
    GetCaptureSessionUseCase,
    ListOrderCaptureSessionsUseCase,
    CompleteCaptureSessionUseCase,
    GetCaptureAttemptImageUseCase,
    RejectCaptureAttemptUseCase,
    NextCaptureAttemptUseCase,
    CloseCaptureSessionUseCase,
    CancelCaptureSessionsOnConsentRevokedUseCase,
    {
      provide: CAPTURE_SESSIONS_ON_CONSENT_REVOKED,
      useExisting: CancelCaptureSessionsOnConsentRevokedUseCase,
    },
    CaptureCommandLog,
    RecordCaptureAttemptUseCase,
    HandleDeviceHelloUseCase,
    CaptureMqttListener,
    { provide: CAPTURE_REPOSITORY, useClass: PrismaCaptureRepository },
    {
      provide: MqttCaptureDeviceGateway,
      inject: [ConfigService],
      useFactory: (config: ConfigService): MqttCaptureDeviceGateway => {
        const url = config.get<string>('operations.mqttUrl');
        const username = config.get<string>('operations.mqttUsername');
        const password = config.get<string>('operations.mqttPassword');
        const settings: MqttSettings | undefined =
          url === undefined || username === undefined || password === undefined
            ? undefined
            : { url, username, password };
        return new MqttCaptureDeviceGateway(settings);
      },
    },
    // USB bridge (PERSO-044..046): every device-bound message also goes to the outbox,
    // which keeps working when MQTT is disabled or the broker is down.
    { provide: CAPTURE_DEVICE_OUTBOX, useClass: PrismaCaptureDeviceOutbox },
    OutboxCaptureDeviceGateway,
    { provide: CAPTURE_SESSION_LOCK, useClass: PrismaCaptureSessionLock },
    {
      provide: CAPTURE_DEVICE_GATEWAY,
      inject: [MqttCaptureDeviceGateway, OutboxCaptureDeviceGateway],
      useFactory: (
        mqtt: MqttCaptureDeviceGateway,
        outbox: OutboxCaptureDeviceGateway,
      ): CompositeCaptureDeviceGateway =>
        new CompositeCaptureDeviceGateway([
          { name: 'mqtt', gateway: mqtt },
          { name: 'outbox', gateway: outbox },
        ]),
    },
    { provide: CAPTURE_MESSAGE_SOURCE, useExisting: MqttCaptureDeviceGateway },
    CaptureDeviceInbound,
    CaptureDeviceBridgeUseCase,
    PullDeviceMessagesUseCase,
    // Device presence (PERSO-047).
    {
      provide: CAPTURE_DEVICE_PRESENCE_STORE,
      useClass: PrismaCaptureDevicePresence,
    },
    CaptureDevicePresenceTracker,
    ListCaptureDevicesUseCase,
    {
      provide: CAPTURE_CONFIG,
      inject: [ConfigService],
      useFactory: (config: ConfigService): CaptureConfig => ({
        sessionTtlSeconds: config.getOrThrow<number>(
          'operations.captureSessionTtlSeconds',
        ),
        qualityThreshold: config.getOrThrow<number>(
          'operations.captureQualityThreshold',
        ),
        allowedDeviceCodes: new Set(
          config.getOrThrow<string[]>('operations.captureDeviceCodes'),
        ),
        deviceLabels: new Map(
          Object.entries(
            config.get<Record<string, string>>(
              'operations.captureDeviceLabels',
            ) ?? {},
          ),
        ),
      }),
    },
  ],
  exports: [CAPTURE_SESSIONS_ON_CONSENT_REVOKED],
})
export class FingerprintCaptureModule {}
