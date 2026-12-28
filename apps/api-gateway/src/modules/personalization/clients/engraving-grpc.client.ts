import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  ASSET_REASONS,
  ENGRAVING_REASONS,
  ENGRAVING_SERVICE_NAME,
  PERSONALIZATION_PACKAGE,
  type CurrentPolicies,
  type EngravingServiceClient,
  type EngravingSource,
  type EngravingSourceCreateRequest,
  type EngravingSourceDeleteRequest,
  type EngravingSourceListRequest,
  type EngravingSourceListResponse,
  type EngravingSourceRenameRequest,
  type EngravingWave,
  type EngravingWaveRequest,
  type ListFingerprintFramesResponse,
  type ListSoundwaveStylesResponse,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const ENGRAVING_GRPC_CLIENT = 'ENGRAVING_GRPC_CLIENT';

/** The storage also has to delete the files. */
const DELETE_TIMEOUT_MS = 20_000;
/** Commerce fetches the recording, has it cleaned (20 s) and stores the result: 50 s at most. */
const CREATE_TIMEOUT_MS = 60_000;
/** Commerce fetches the cleaned recording and has it drawn: 23 s at most. */
const WAVE_TIMEOUT_MS = 30_000;

export function engravingGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: ENGRAVING_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.commerceGrpcUrl',
    protoPackage: PERSONALIZATION_PACKAGE,
    protoFile: 'personalization/v1/engraving.proto',
    optional: true,
  });
}

@Injectable()
export class EngravingGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private service!: EngravingServiceClient;

  constructor(
    @Inject(ENGRAVING_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.commerceInternalGrpcSecret', {
      optional: true,
      outageReasons: [
        ASSET_REASONS.STORAGE_UNAVAILABLE,
        ENGRAVING_REASONS.WORKER_UNAVAILABLE,
      ],
      unprocessableReasons: [
        ENGRAVING_REASONS.AUDIO_UNREADABLE,
        ENGRAVING_REASONS.AUDIO_DURATION,
        ENGRAVING_REASONS.AUDIO_SILENT,
        ENGRAVING_REASONS.SEGMENT_OUT_OF_RANGE,
      ],
    });
  }

  onModuleInit(): void {
    this.service = this.grpcClient.getService<EngravingServiceClient>(
      ENGRAVING_SERVICE_NAME,
    );
  }

  listSources(
    request: EngravingSourceListRequest,
  ): Promise<EngravingSourceListResponse> {
    return this.unary((metadata) =>
      this.service.listEngravingSources(request, metadata),
    );
  }

  createSource(
    request: EngravingSourceCreateRequest,
  ): Promise<EngravingSource> {
    return this.unary(
      (metadata) => this.service.createEngravingSource(request, metadata),
      CREATE_TIMEOUT_MS,
    );
  }

  renameSource(
    request: EngravingSourceRenameRequest,
  ): Promise<EngravingSource> {
    return this.unary((metadata) =>
      this.service.renameEngravingSource(request, metadata),
    );
  }

  async deleteSource(request: EngravingSourceDeleteRequest): Promise<void> {
    await this.unary(
      (metadata) => this.service.deleteEngravingSource(request, metadata),
      DELETE_TIMEOUT_MS,
    );
  }

  drawWave(request: EngravingWaveRequest): Promise<EngravingWave> {
    return this.unary(
      (metadata) => this.service.drawEngravingWave(request, metadata),
      WAVE_TIMEOUT_MS,
    );
  }

  getCurrentPolicies(): Promise<CurrentPolicies> {
    return this.unary((metadata) =>
      this.service.getEngravingPolicies({}, metadata),
    );
  }

  listWaveStyles(): Promise<ListSoundwaveStylesResponse> {
    return this.unary((metadata) => this.service.listWaveStyles({}, metadata));
  }

  listPrintFrames(): Promise<ListFingerprintFramesResponse> {
    return this.unary((metadata) => this.service.listPrintFrames({}, metadata));
  }
}
