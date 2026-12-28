import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '@app/common';
import { EngravingGrpcClient } from '../../clients/engraving-grpc.client';
import { ApiListFingerprintFramesDocs } from '../docs/fingerprint-frames.swagger';
import type { FingerprintFramesResponseDto } from '../dto/fingerprint-frames.response.dto';
import { toFingerprintFramesResponse } from '../mappers/fingerprint-frames-http.mapper';

@ApiTags('engraving-sources')
@Controller('personalization/fingerprint')
export class FingerprintFramesController {
  constructor(private readonly engraving: EngravingGrpcClient) {}

  // [PERSO-036] GET /api/v1/personalization/fingerprint/frames
  @Public()
  @Get('frames')
  @ApiListFingerprintFramesDocs()
  async listFrames(): Promise<FingerprintFramesResponseDto> {
    return toFingerprintFramesResponse(await this.engraving.listPrintFrames());
  }
}
