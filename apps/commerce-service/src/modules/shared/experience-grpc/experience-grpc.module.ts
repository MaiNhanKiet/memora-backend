import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OutboundGrpcConnection, type OutboundGrpcTarget } from '@app/common';
import { EXPERIENCE_PACKAGE } from '@app/contracts';
import { AssetFiles } from './asset-files';
import { EvidenceFiles } from './evidence-files';
import { EXPERIENCE_GRPC } from './experience-grpc.token';
import { Notices } from './notices';
import { PlatformSettings } from './platform-settings';
import { RingMemories } from './ring-memories';

@Module({
  providers: [
    {
      provide: EXPERIENCE_GRPC,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new OutboundGrpcConnection({
          target: config.get<OutboundGrpcTarget>(
            'commerce.experienceNotifications',
          ),
          packages: [EXPERIENCE_PACKAGE],
          protoFiles: [
            'experience/v1/platform.proto',
            'experience/v1/notification.proto',
            'experience/v1/memory.proto',
          ],
        }),
    },
    AssetFiles,
    EvidenceFiles,
    Notices,
    PlatformSettings,
    RingMemories,
  ],
  exports: [
    EXPERIENCE_GRPC,
    AssetFiles,
    EvidenceFiles,
    Notices,
    PlatformSettings,
    RingMemories,
  ],
})
export class ExperienceGrpcModule {}
