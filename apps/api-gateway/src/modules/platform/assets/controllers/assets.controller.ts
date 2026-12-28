import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { AuthenticatedPrincipal } from '@app/auth';
import { assetUploadProblem } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { PlatformAssetGrpcClient } from '../../clients/platform-asset-grpc.client';
import { ApiCreateAssetUpload, ApiGetAssetUrl } from '../docs/assets.swagger';
import {
  CreateAssetUploadDto,
  type AssetUploadDto,
  type AssetUrlDto,
} from '../dto/asset.dto';
import { AssetUploadAccessService } from '../services/asset-upload-access.service';

/** `platform.assets`. The file itself never passes through this Gateway. */
@ApiTags('platform-assets')
@Controller('assets')
export class AssetsController {
  constructor(
    private readonly assets: PlatformAssetGrpcClient,
    private readonly access: AssetUploadAccessService,
  ) {}

  @Post('uploads')
  @Header('Cache-Control', 'no-store')
  @ApiCreateAssetUpload()
  async createUpload(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() body: CreateAssetUploadDto,
  ): Promise<AssetUploadDto> {
    const problem = assetUploadProblem(body);
    if (problem !== undefined) throw new BadRequestException(problem);
    await this.access.assertMayUpload(user, body.assetType, body.isPrivate);
    const { assetId, uploadUrl, method, headers, expiresAt } =
      await this.assets.createUpload({
        actor: toVerifiedActor(user),
        assetType: body.assetType,
        fileName: body.fileName,
        mimeType: body.mimeType,
        sizeBytes: body.sizeBytes,
        isPrivate: body.isPrivate,
      });
    return { assetId, uploadUrl, method, headers, expiresAt };
  }

  @Get(':assetId/url')
  @Header('Cache-Control', 'no-store')
  @ApiGetAssetUrl()
  async getUrl(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('assetId', ParseUUIDPipe) assetId: string,
  ): Promise<AssetUrlDto> {
    const { url, expiresAt, fileName, mimeType, sizeBytes } =
      await this.assets.getUrl({ actor: toVerifiedActor(user), assetId });
    return { url, expiresAt, fileName, mimeType, sizeBytes: Number(sizeBytes) };
  }
}
