import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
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
import { FinalQcGrpcClient } from '../../clients/final-qc-grpc.client';
import {
  ApiApplyFinalQcDisposition,
  ApiListFinalQcQueue,
  ApiRecordFinalQc,
  ApiCreateFinalQcEvidenceUploads,
  ApiListAttemptFinalQcResults,
  ApiResolveProductionException,
} from '../docs/final-qc.swagger';
import {
  ApplyFinalQcDispositionDto,
  FinalQcQueueQueryDto,
  RecordClaimQcDto,
  RecordFinalQcDto,
  FinalQcEvidenceUploadsDto,
  ResolveProductionExceptionDto,
} from '../dto/final-qc.dto';

@ApiTags('production-final-qc')
@Controller('admin/production')
@RequirePermissions(PERMISSIONS.FINAL_QC)
export class FinalQcController {
  constructor(private readonly client: FinalQcGrpcClient) {}

  @Get('qc/queue')
  @Header('Cache-Control', 'private, no-store')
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

  @Post('attempts/:attemptId/qc/evidence/uploads')
  @Header('Cache-Control', 'private, no-store')
  @ApiCreateFinalQcEvidenceUploads()
  uploadEvidence(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('attemptId', ParseUUIDPipe) attemptId: string,
    @Body() body: FinalQcEvidenceUploadsDto,
  ) {
    return this.client.createFinalQcEvidenceUploads({
      actor: toVerifiedActor(user),
      attemptId,
      files: body.files,
    });
  }

  @Get('attempts/:attemptId/qc')
  @Header('Cache-Control', 'private, no-store')
  @ApiListAttemptFinalQcResults()
  history(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('attemptId', ParseUUIDPipe) attemptId: string,
  ) {
    return this.client.listAttemptFinalQcResults({
      actor: toVerifiedActor(user),
      attemptId,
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
      evidenceIds: body.evidenceIds,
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
    if (body.decision === 'PROCEED' || body.decision === 'REWORK') {
      if (
        !body.requestId ||
        body.certifiedStoneDecisions !== undefined ||
        (body.decision === 'REWORK' ? !body.stepId : body.stepId !== undefined)
      )
        throw new BadRequestException(
          'Supply a request ID and a step only for REWORK',
        );
      return this.client.resolveProductionException({
        actor: toVerifiedActor(user),
        exceptionId,
        decision: body.decision,
        reason: body.reason,
        requestId: body.requestId,
        stepId: body.stepId,
      });
    }
    if (body.requestId !== undefined || body.stepId !== undefined)
      throw new BadRequestException(
        'These fields apply to handover recovery decisions',
      );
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

@ApiTags('after-sales-qc')
@Controller('admin/claims')
@Roles('MANAGER')
@RequirePermissions(PERMISSIONS.FINAL_QC)
export class ClaimQcController {
  constructor(private readonly client: FinalQcGrpcClient) {}

  @Post(':claimId/qc')
  @HttpCode(HttpStatus.OK)
  @ApiRecordFinalQc()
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
