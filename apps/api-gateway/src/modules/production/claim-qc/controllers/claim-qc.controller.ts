import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  RequirePermissions,
  Roles,
  type AuthenticatedPrincipal,
} from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { ClaimQcGrpcClient } from '../../clients/claim-qc-grpc.client';
import { ApiRecordClaimQc } from '../docs/claim-qc.swagger';
import { RecordClaimQcDto } from '../dto/claim-qc.dto';

@ApiTags('after-sales-qc')
@Controller('admin/claims')
@Roles('MANAGER')
@RequirePermissions(PERMISSIONS.FINAL_QC)
export class ClaimQcController {
  constructor(private readonly client: ClaimQcGrpcClient) {}

  @Post(':claimId/qc')
  @HttpCode(HttpStatus.OK)
  @ApiRecordClaimQc()
  record(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() body: RecordClaimQcDto,
  ) {
    return this.client.recordFinalQc({
      ...body,
      actor: toVerifiedActor(user),
      claimId,
    });
  }
}
