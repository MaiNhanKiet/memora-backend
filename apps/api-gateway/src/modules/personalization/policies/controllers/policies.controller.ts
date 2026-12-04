import { Controller, Get, Header } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '@app/common';
import { PersonalizationGrpcClient } from '../../clients/personalization-grpc.client';
import { ApiGetCurrentPoliciesDocs } from '../docs/policies.swagger';
import type { CurrentPoliciesResponseDto } from '../dto/current-policies.response.dto';

@ApiTags('policies')
@Controller('personalization/policies')
export class PoliciesController {
  constructor(
    private readonly personalizationClient: PersonalizationGrpcClient,
  ) {}

  // GET /api/v1/personalization/policies/current
  @Public()
  @Get('current')
  @Header('Cache-Control', 'public, max-age=300')
  @ApiGetCurrentPoliciesDocs()
  async getCurrent(): Promise<CurrentPoliciesResponseDto> {
    const policies = await this.personalizationClient.getCurrentPolicies();
    return {
      consentPolicyVersion: policies.consentPolicyVersion,
      privacyNoticeVersion: policies.privacyNoticeVersion,
    };
  }
}
