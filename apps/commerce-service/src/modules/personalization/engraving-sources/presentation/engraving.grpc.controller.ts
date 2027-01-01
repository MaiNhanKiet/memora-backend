import { Controller, Inject, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  ENGRAVING_SERVICE_NAME,
  type CurrentPolicies,
  type EngravingSource,
  type EngravingSourceCreateRequest,
  type EngravingSourceDeleteRequest,
  type EngravingSourceDeleteResponse,
  type EngravingSourceListRequest,
  type EngravingSourceListResponse,
  type EngravingSourceRenameRequest,
  type EngravingWave,
  type EngravingWaveRequest,
  type ListFingerprintFramesResponse,
  type ListSoundwaveStylesResponse,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { CURRENT_POLICIES } from '../application/current-policies';
import { EngravingSourceUseCases } from '../application/engraving-source.use-cases';
import { PrintFramesUseCase } from '../application/print-frames.use-case';
import { WaveStylesUseCase } from '../application/wave-styles.use-case';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class EngravingGrpcController {
  constructor(
    private readonly sources: EngravingSourceUseCases,
    private readonly styles: WaveStylesUseCase,
    private readonly frames: PrintFramesUseCase,
    @Inject(CURRENT_POLICIES) private readonly policies: CurrentPolicies,
  ) {}

  @GrpcMethod(ENGRAVING_SERVICE_NAME, 'ListEngravingSources')
  listEngravingSources(
    request: EngravingSourceListRequest,
  ): Promise<EngravingSourceListResponse> {
    return this.sources.list(request);
  }

  @GrpcMethod(ENGRAVING_SERVICE_NAME, 'CreateEngravingSource')
  createEngravingSource(
    request: EngravingSourceCreateRequest,
  ): Promise<EngravingSource> {
    return this.sources.create(request);
  }

  @GrpcMethod(ENGRAVING_SERVICE_NAME, 'RenameEngravingSource')
  renameEngravingSource(
    request: EngravingSourceRenameRequest,
  ): Promise<EngravingSource> {
    return this.sources.rename(request);
  }

  @GrpcMethod(ENGRAVING_SERVICE_NAME, 'DeleteEngravingSource')
  async deleteEngravingSource(
    request: EngravingSourceDeleteRequest,
  ): Promise<EngravingSourceDeleteResponse> {
    await this.sources.delete(request);
    return {};
  }

  @GrpcMethod(ENGRAVING_SERVICE_NAME, 'DrawEngravingWave')
  drawEngravingWave(request: EngravingWaveRequest): Promise<EngravingWave> {
    return this.sources.draw(request);
  }

  @GrpcMethod(ENGRAVING_SERVICE_NAME, 'GetEngravingPolicies')
  getEngravingPolicies(): CurrentPolicies {
    return this.policies;
  }

  @GrpcMethod(ENGRAVING_SERVICE_NAME, 'ListWaveStyles')
  listWaveStyles(): Promise<ListSoundwaveStylesResponse> {
    return this.styles.list();
  }

  @GrpcMethod(ENGRAVING_SERVICE_NAME, 'ListPrintFrames')
  listPrintFrames(): Promise<ListFingerprintFramesResponse> {
    return this.frames.list();
  }
}
