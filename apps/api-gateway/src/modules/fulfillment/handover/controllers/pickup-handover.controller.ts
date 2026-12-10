import {
  BadRequestException,
  Query,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import { AllowGuest } from '@app/common';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { CurrentGuest } from '../../../../common/decorators/current-guest.decorator';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import {
  toActorFromUserOrGuest,
  toVerifiedActor,
} from '../../../../common/grpc/verified-actor';
import { PickupCustomerAccess } from '../services/pickup-customer-access.service';
import { PickupHandoverGrpcClient } from '../../clients/pickup-handover-grpc.client';
import {
  ApiCompletePickup,
  ApiDeliveryQrReissue,
  ApiCreatePickupSession,
  ApiReadPickupSession,
  ApiListPickupSessionsForStaff,
  ApiReadPickupSessionForStaff,
  ApiReadPickupStatus,
  ApiVerifyPickup,
  ApiReportPickupException,
  ApiReadPickupException,
  ApiListPickupExceptions,
} from '../docs/pickup-handover.swagger';
import {
  CompletePickupDto,
  CreatePickupSessionDto,
  IssueDeliveryQrReissueDto,
  ListPickupSessionsQueryDto,
  ReissueDeliveryQrDto,
  PickupSessionScopeQueryDto,
  VerifyPickupRecipientDto,
  ReportPickupExceptionDto,
  ListPickupExceptionsQueryDto,
} from '../dto/pickup-handover.dto';

@ApiTags('fulfillment-pickup')
@Controller()
export class PickupHandoverController {
  constructor(
    private readonly client: PickupHandoverGrpcClient,
    private readonly access: PickupCustomerAccess,
  ) {}

  @AllowGuest({ verified: true })
  @Post('orders/:orderId/handover/qr-reissue/challenge')
  @HttpCode(HttpStatus.ACCEPTED)
  @Header('Cache-Control', 'private, no-store')
  @ApiDeliveryQrReissue(true)
  async issueDeliveryQrChallenge(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() body: IssueDeliveryQrReissueDto,
  ) {
    await this.access.requirePermission(user, PERMISSIONS.ORDER_READ_OWN);
    return this.client.issueDeliveryQrReissueChallenge({
      ...body,
      orderId,
      actor: toActorFromUserOrGuest(user, guest),
    });
  }

  @AllowGuest({ verified: true })
  @Post('orders/:orderId/handover/qr-reissue')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'private, no-store')
  @ApiDeliveryQrReissue()
  async reissueDeliveryQr(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() body: ReissueDeliveryQrDto,
  ) {
    await this.access.requirePermission(user, PERMISSIONS.ORDER_READ_OWN);
    return this.client.reissueDeliveryQr({
      ...body,
      orderId,
      actor: toActorFromUserOrGuest(user, guest),
    });
  }

  @RequirePermissions(PERMISSIONS.PICKUP_HANDOVER)
  @Post('admin/fulfillment/handover-sessions')
  @ApiCreatePickupSession()
  create(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() body: CreatePickupSessionDto,
  ) {
    if (Boolean(body.claimId) === Boolean(body.orderId))
      throw new BadRequestException('Supply either orderId or claimId');
    return this.client.createPickupHandoverSession({
      actor: toVerifiedActor(user),
      orderId: body.orderId ?? '',
      claimId: body.claimId,
      expectedSessionId: body.expectedSessionId,
      reason: body.reason,
    });
  }

  @AllowGuest({ verified: true })
  @Get('fulfillment/handover-sessions/:sessionId')
  @Header('Cache-Control', 'no-store')
  @ApiReadPickupSession()
  async get(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Query() query: PickupSessionScopeQueryDto,
  ) {
    await this.access.requirePermission(
      user,
      query.scope === 'AFTER_SALES'
        ? PERMISSIONS.CLAIM_SUBMIT_OWN
        : PERMISSIONS.ORDER_READ_OWN,
    );
    return this.client.getPickupHandoverSession({
      actor: toActorFromUserOrGuest(user, guest),
      sessionId,
      scope: query.scope,
    });
  }

  @RequirePermissions(PERMISSIONS.PICKUP_HANDOVER)
  @Get('admin/fulfillment/handover-sessions')
  @Header('Cache-Control', 'no-store')
  @ApiListPickupSessionsForStaff()
  listForStaff(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: ListPickupSessionsQueryDto,
  ) {
    return this.client.listPickupHandoverSessionsForStaff({
      actor: toVerifiedActor(user),
      orderId: query.orderId,
    });
  }

  @RequirePermissions(PERMISSIONS.PICKUP_HANDOVER)
  @Get('admin/fulfillment/handover-sessions/:sessionId')
  @Header('Cache-Control', 'no-store')
  @ApiReadPickupSessionForStaff()
  getForStaff(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
  ) {
    return this.client.getPickupHandoverSessionForStaff({
      actor: toVerifiedActor(user),
      sessionId,
    });
  }

  @RequirePermissions(PERMISSIONS.PICKUP_HANDOVER)
  @Post('fulfillment/handover-sessions/:sessionId/verify')
  @HttpCode(HttpStatus.OK)
  @ApiVerifyPickup()
  verify(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Query() query: PickupSessionScopeQueryDto,
    @Body() body: VerifyPickupRecipientDto,
  ) {
    return this.client.verifyPickupRecipient({
      actor: toVerifiedActor(user),
      sessionId,
      scope: query.scope,
      qrToken: body.qrToken,
    });
  }

  @RequirePermissions(PERMISSIONS.PICKUP_HANDOVER)
  @Post('fulfillment/handover-sessions/:sessionId/complete')
  @HttpCode(HttpStatus.OK)
  @ApiCompletePickup()
  complete(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Query() query: PickupSessionScopeQueryDto,
    @Body() body: CompletePickupDto,
  ) {
    return this.client.completePickupHandover({
      actor: toVerifiedActor(user),
      sessionId,
      scope: query.scope,
      ringItemIds: body.ringItemIds,
      notes: body.notes,
    });
  }

  @AllowGuest({ verified: true })
  @Get('orders/:orderId/handover')
  @ApiReadPickupStatus()
  async status(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ) {
    await this.access.requirePermission(user, PERMISSIONS.ORDER_READ_OWN);
    return this.client.getPickupHandoverStatus({
      actor: toActorFromUserOrGuest(user, guest),
      orderId,
    });
  }

  @RequirePermissions(PERMISSIONS.PICKUP_HANDOVER)
  @Post('admin/orders/:orderId/pickup-exceptions')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 3 * 1024 * 1024, files: 1 },
    }),
  )
  @ApiReportPickupException()
  reportPickupException(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() body: ReportPickupExceptionDto,
    @UploadedFile() file?: { buffer: Buffer; mimetype: string },
  ) {
    return this.client.reportPickupException({
      actor: toVerifiedActor(user),
      orderId,
      requestId: body.requestId,
      issueCode: body.issueCode,
      ringItemIds: body.ringItemIds,
      note: body.note,
      evidenceBytes: file?.buffer,
      evidenceContentType: file?.mimetype,
    });
  }

  @RequirePermissions(PERMISSIONS.PICKUP_HANDOVER)
  @Get('admin/orders/:orderId/pickup-exceptions')
  @Header('Cache-Control', 'no-store')
  @ApiListPickupExceptions()
  listPickupExceptions(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Query() query: ListPickupExceptionsQueryDto,
  ) {
    return this.client.listPickupExceptions({
      actor: toVerifiedActor(user),
      orderId,
      status: query.status ?? 'OPEN',
    });
  }

  @RequirePermissions(PERMISSIONS.PICKUP_HANDOVER)
  @Get('admin/orders/:orderId/pickup-exceptions/:exceptionId')
  @Header('Cache-Control', 'no-store')
  @ApiReadPickupException()
  getPickupException(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('exceptionId', ParseUUIDPipe) exceptionId: string,
  ) {
    return this.client.getPickupException({
      actor: toVerifiedActor(user),
      orderId,
      exceptionId,
    });
  }
}
