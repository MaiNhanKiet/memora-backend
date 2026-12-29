import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { ClaimsStaffGrpcClient } from '../../clients/claims-staff-grpc.client';
import { ApiLookUpRingDocs } from '../docs/claims-staff.swagger';
import { RingLookupQueryDto } from '../dto/claims-staff.request.dto';
import type { RingLookupDto } from '../dto/claims-staff.response.dto';
import { toRingLookupDto } from '../mappers/claims-staff-http.mapper';

@ApiTags('after-sales-claims-staff')
@Controller('admin/after-sales/rings')
@RequirePermissions(PERMISSIONS.CLAIM_INTAKE)
export class RingLookupController {
  constructor(private readonly claims: ClaimsStaffGrpcClient) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ApiLookUpRingDocs()
  async lookUp(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() { serialNo }: RingLookupQueryDto,
  ): Promise<RingLookupDto> {
    return toRingLookupDto(
      await this.claims.lookUpRing({ actor: toVerifiedActor(user), serialNo }),
    );
  }
}
