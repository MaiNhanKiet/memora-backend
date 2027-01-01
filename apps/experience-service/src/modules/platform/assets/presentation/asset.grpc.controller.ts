import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  PLATFORM_ASSET_SERVICE_NAME,
  type CreateAssetUploadRequest,
  type CreateAssetUploadResponse,
  type DeleteAssetsRequest,
  type DeleteAssetsResponse,
  type GetAssetUrlRequest,
  type GetAssetUrlResponse,
  type PlatformAssetServiceGrpcController,
  type ReadGlbStructureRequest,
  type ReadGlbStructureResponse,
  type ResolveAssetsRequest,
  type ResolveAssetsResponse,
} from '@app/contracts';
import { ExperienceInternalGrpcAuthGuard } from '../../../../grpc/experience-internal-grpc-auth.guard';
import { AssetUseCases } from '../application/asset.use-cases';

@Controller()
@UseGuards(ExperienceInternalGrpcAuthGuard)
export class AssetGrpcController implements PlatformAssetServiceGrpcController {
  constructor(private readonly assets: AssetUseCases) {}

  @GrpcMethod(PLATFORM_ASSET_SERVICE_NAME, 'CreateAssetUpload')
  createAssetUpload(
    request: CreateAssetUploadRequest,
  ): Promise<CreateAssetUploadResponse> {
    // uint64 is a string on the wire.
    return this.assets.createUpload({
      ...request,
      sizeBytes: Number(request.sizeBytes),
    });
  }

  @GrpcMethod(PLATFORM_ASSET_SERVICE_NAME, 'GetAssetUrl')
  getAssetUrl(request: GetAssetUrlRequest): Promise<GetAssetUrlResponse> {
    return this.assets.getUrl(request);
  }

  @GrpcMethod(PLATFORM_ASSET_SERVICE_NAME, 'ResolveAssets')
  resolveAssets(request: ResolveAssetsRequest): Promise<ResolveAssetsResponse> {
    return this.assets.resolve(request);
  }

  @GrpcMethod(PLATFORM_ASSET_SERVICE_NAME, 'DeleteAssets')
  deleteAssets(request: DeleteAssetsRequest): Promise<DeleteAssetsResponse> {
    return this.assets.delete(request);
  }

  @GrpcMethod(PLATFORM_ASSET_SERVICE_NAME, 'ReadGlbStructure')
  readGlbStructure(
    request: ReadGlbStructureRequest,
  ): Promise<ReadGlbStructureResponse> {
    return this.assets.readGlbStructure(request);
  }
}
