import { ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedPrincipal } from '@app/auth';
import {
  ASSET_UPLOAD_RULES,
  PERMISSIONS,
  type UploadableAssetType,
} from '@app/contracts';
import { IamGrpcPermissionResolver } from '../../../iam/authorization/iam-grpc-permission.resolver';

/** The permission depends on the body, so a route decorator cannot say it. */
@Injectable()
export class AssetUploadAccessService {
  constructor(private readonly permissions: IamGrpcPermissionResolver) {}

  async assertMayUpload(
    user: AuthenticatedPrincipal,
    assetType: UploadableAssetType,
    isPrivate: boolean,
  ): Promise<void> {
    const needed = new Set<string>();
    const { permission } = ASSET_UPLOAD_RULES[assetType];
    if (permission !== undefined) needed.add(permission);
    if (!isPrivate) needed.add(PERMISSIONS.CATALOG_MANAGE);
    if (
      needed.size > 0 &&
      !(await this.permissions.hasAllPermissions(user, [...needed]))
    ) {
      throw new ForbiddenException();
    }
  }
}
