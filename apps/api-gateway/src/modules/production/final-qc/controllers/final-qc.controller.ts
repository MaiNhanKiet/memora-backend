import {
  BadRequestException,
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
  ApiApplyFinalQcDisposition,
  ApiListFinalQcQueue,
  ApiRecordFinalQc,
  ApiResolveProductionException,
} from '../docs/final-qc.swagger';
import {
  ApplyFinalQcDispositionDto,
  FinalQcQueueQueryDto,
  RecordFinalQcDto,
  ResolveProductionExceptionDto,
} from '../dto/final-qc.dto';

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
      status: query.status,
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
      workOrderId: body.workOrderId,
      result: body.result,
      checklist: body.checklist,
      notes: body.notes,
    });
  }

  @Post('qc/:qcResultId/disposition')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.PRODUCTION_DISPOSITION)
  @ApiApplyFinalQcDisposition()
  applyDisposition(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('qcResultId', ParseUUIDPipe) qcResultId: string,
    @Body() body: ApplyFinalQcDispositionDto,
  ) {
    return this.client.applyFinalQcDisposition({
      actor: toVerifiedActor(user),
      qcResultId,
      disposition: body.disposition,
      stepId: body.stepId,
      reason: body.reason,
      evidenceNote: body.evidenceNote,
      materials: body.materials,
    });
  }

  @Post('exceptions/:exceptionId/resolve')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.PRODUCTION_EXCEPTION_APPROVE)
  @ApiResolveProductionException()
  resolveProductionException(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('exceptionId', ParseUUIDPipe) exceptionId: string,
    @Body() body: ResolveProductionExceptionDto,
  ) {
    if (body.decision === 'RESUME') {
      if (body.certifiedStoneDecisions !== undefined) {
        throw new BadRequestException(
          'Stone decisions are only allowed for REMAKE',
        );
      }
      return this.client.resolveProductionException({
        actor: toVerifiedActor(user),
        exceptionId,
        decision: body.decision,
        reason: body.reason,
      });
    }
    return this.client.resolveProductionException({
      actor: toVerifiedActor(user),
      exceptionId,
      decision: body.decision,
      reason: body.reason,
      certifiedStoneDecisions: body.certifiedStoneDecisions,
    });
  }
}
