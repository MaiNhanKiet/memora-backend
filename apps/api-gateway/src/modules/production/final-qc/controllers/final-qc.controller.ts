import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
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
import { FinalQcGrpcClient } from '../clients/final-qc-grpc.client';
import {
  ApiListFinalQcQueue,
  ApiRecordFinalQc,
} from '../docs/final-qc.swagger';
import { FinalQcQueueQueryDto, RecordFinalQcDto } from '../dto/final-qc.dto';

@ApiTags('production-final-qc')
@Controller('admin/production')
@Roles('MANAGER')
@RequirePermissions(PERMISSIONS.FINAL_QC)
export class FinalQcController {
  constructor(private readonly client: FinalQcGrpcClient) {}

  @Get('qc/queue')
  @ApiListFinalQcQueue()
  queue(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: FinalQcQueueQueryDto,
  ) {
    return this.client.listFinalQcQueue({
      actor: toVerifiedActor(user),
      orderId: query.orderId,
      page: query.page,
      limit: query.limit,
    });
  }

  @Post('attempts/:attemptId/qc')
  @HttpCode(HttpStatus.OK)
  @ApiRecordFinalQc()
  record(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('attemptId', ParseUUIDPipe) attemptId: string,
    @Body() body: RecordFinalQcDto,
  ) {
    return this.client.recordFinalQc({
      actor: toVerifiedActor(user),
      attemptId,
      result: body.result,
      checklist: body.checklist,
      notes: body.notes,
    });
  }
}
