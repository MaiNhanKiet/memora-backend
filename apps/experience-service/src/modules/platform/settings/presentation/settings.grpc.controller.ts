import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  PLATFORM_SETTINGS_SERVICE_NAME,
  type GetSettingsRequest,
  type GetSettingsResponse,
  type PlatformSettingsServiceGrpcController,
  type Setting,
  type UpdateSettingRequest,
} from '@app/contracts';
import { ExperienceInternalGrpcAuthGuard } from '../../../../grpc/experience-internal-grpc-auth.guard';
import { SettingsUseCases } from '../application/settings.use-cases';

@Controller()
@UseGuards(ExperienceInternalGrpcAuthGuard)
export class SettingsGrpcController implements PlatformSettingsServiceGrpcController {
  constructor(private readonly settings: SettingsUseCases) {}

  @GrpcMethod(PLATFORM_SETTINGS_SERVICE_NAME, 'GetSettings')
  getSettings(request: GetSettingsRequest): Promise<GetSettingsResponse> {
    return this.settings.get(request);
  }

  @GrpcMethod(PLATFORM_SETTINGS_SERVICE_NAME, 'UpdateSetting')
  updateSetting(request: UpdateSettingRequest): Promise<Setting> {
    return this.settings.update(request);
  }
}
