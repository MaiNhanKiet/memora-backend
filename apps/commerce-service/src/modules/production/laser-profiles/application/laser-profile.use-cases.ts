import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import type {
  ApproveLaserProfileRequest,
  CreateLaserProfileRequest,
  ListLaserProfilesRequest,
  ListLaserProfilesResponse,
  LaserProfile,
} from '@app/contracts';
import {
  LASER_MATERIAL_CATALOG,
  LASER_PROFILE_REPOSITORY,
  type LaserMaterialCatalog,
  type LaserProfileRepository,
} from './laser-profile.repository';
import { parseListFilters, parseNewProfile } from './laser-profile.validation';

@Injectable()
export class LaserProfileUseCases {
  constructor(
    @Inject(LASER_PROFILE_REPOSITORY)
    private readonly profiles: LaserProfileRepository,
    @Inject(LASER_MATERIAL_CATALOG)
    private readonly materials: LaserMaterialCatalog,
  ) {}

  async list(
    request: ListLaserProfilesRequest,
  ): Promise<ListLaserProfilesResponse> {
    const filters = parseListFilters(request);
    const { items, total } = await this.profiles.list(filters);
    return { items, page: filters.page, limit: filters.limit, total };
  }

  async create(
    request: CreateLaserProfileRequest,
    actorUserId: string,
  ): Promise<LaserProfile> {
    const input = parseNewProfile(request, actorUserId);
    await this.materials.assertMaterialExists(input.materialId);
    return this.profiles.createDraft(input);
  }

  approve(
    request: ApproveLaserProfileRequest,
    actorUserId: string,
  ): Promise<LaserProfile> {
    if (typeof request.profileId !== 'string' || !isUUID(request.profileId))
      throw new BadRequestException('Invalid laser profile id');
    let expectedUpdatedAt: Date | undefined;
    if (request.expectedUpdatedAt !== undefined) {
      expectedUpdatedAt = new Date(request.expectedUpdatedAt);
      if (Number.isNaN(expectedUpdatedAt.getTime()))
        throw new BadRequestException('Invalid expectedUpdatedAt');
    }
    return this.profiles.approve({
      profileId: request.profileId.toLowerCase(),
      approvedByUserId: actorUserId,
      expectedUpdatedAt,
    });
  }
}
