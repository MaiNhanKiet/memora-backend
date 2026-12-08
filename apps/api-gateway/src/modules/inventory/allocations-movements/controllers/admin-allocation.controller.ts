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
import { RequirePermissions } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import type { AuthenticatedPrincipal } from '@app/auth';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { ExtendCertifiedGemstoneReservationDto } from '../dto/allocate-inventory.request.dto';
import { InventoryGrpcClient } from '../../clients/inventory-grpc.client';
import {
  AllocateInventoryBodyDto,
  HoldInventoryBodyDto,
  ListInventoryAllocationsQueryDto,
  ReleaseInventoryBodyDto,
} from '../dto';
import {
  ApiAllocateInventoryDocs,
  ApiConsumeInventoryDocs,
  ApiHoldInventoryDocs,
  ApiListInventoryAllocations,
  ApiReleaseInventoryDocs,
  ApiReserveInventoryDocs,
  ApiExtendCertifiedGemstoneReservation,
} from '../docs/admin-allocation.swagger';
import {
  toAllocateInventoryGrpcRequest,
  toConsumeInventoryGrpcRequest,
  toHoldInventoryGrpcRequest,
  toReleaseInventoryGrpcRequest,
  toReserveInventoryGrpcRequest,
} from '../mappers/allocation-movement-http.mapper';

@ApiTags('commerce-admin-inventory')
@Controller('admin/inventory/allocations')
export class AdminAllocationController {
  constructor(private readonly inventoryClient: InventoryGrpcClient) {}

  @RequirePermissions(PERMISSIONS.INVENTORY_ALLOCATE)
  @Get()
  @ApiListInventoryAllocations()
  async listAllocations(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query() query: ListInventoryAllocationsQueryDto,
  ) {
    if (!query.orderId && !query.ringItemId)
      throw new BadRequestException('orderId or ringItemId is required');
    const result = await this.inventoryClient.listInventoryAllocations({
      actor: toVerifiedActor(principal),
      orderId: query.orderId,
      ringItemId: query.ringItemId,
      status: query.status,
      page: query.page,
      limit: query.limit,
    });
    return toPaginatedSuccessResponse({
      data: result.items ?? [],
      pagination: {
        page: result.page,
        limit: result.limit,
        total: result.total,
        totalPages: Math.ceil(result.total / result.limit),
      },
    });
  }

  // ---------------------------------------------------------------------------
  // [INVEN-007] POST /api/v1/admin/inventory/allocations/hold
  // ---------------------------------------------------------------------------
  @RequirePermissions(PERMISSIONS.INVENTORY_ALLOCATE)
  @Post('hold')
  @HttpCode(HttpStatus.CREATED)
  @ApiHoldInventoryDocs()
  async holdInventory(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() body: HoldInventoryBodyDto,
  ) {
    const actor = toVerifiedActor(principal);
    return this.inventoryClient.holdInventory(
      toHoldInventoryGrpcRequest(actor, body),
    );
  }

  // ---------------------------------------------------------------------------
  // [INVEN-008] POST /api/v1/admin/inventory/allocations/:allocationId/reserve
  // ---------------------------------------------------------------------------
  @RequirePermissions(PERMISSIONS.INVENTORY_ALLOCATE)
  @Post(':allocationId/reserve')
  @HttpCode(HttpStatus.OK)
  @ApiReserveInventoryDocs()
  async reserveInventory(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('allocationId', ParseUUIDPipe) allocationId: string,
  ) {
    const actor = toVerifiedActor(principal);
    return this.inventoryClient.reserveInventory(
      toReserveInventoryGrpcRequest(actor, allocationId),
    );
  }

  // ---------------------------------------------------------------------------
  // [INVEN-009] POST /api/v1/admin/inventory/allocations/:allocationId/allocate
  // ---------------------------------------------------------------------------
  @RequirePermissions(PERMISSIONS.INVENTORY_ALLOCATE)
  @Post(':allocationId/extend-reservation')
  @HttpCode(HttpStatus.OK)
  @ApiExtendCertifiedGemstoneReservation()
  extendReservation(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('allocationId', ParseUUIDPipe) allocationId: string,
    @Body() body: ExtendCertifiedGemstoneReservationDto,
  ) {
    return this.inventoryClient.extendCertifiedGemstoneReservation({
      actor: toVerifiedActor(principal),
      allocationId,
      requestedExpiresAt: body.requestedExpiresAt,
      expectedExpiresAt: body.expectedExpiresAt,
      reason: body.reason,
    });
  }

  @RequirePermissions(PERMISSIONS.INVENTORY_ALLOCATE)
  @Post(':allocationId/allocate')
  @HttpCode(HttpStatus.OK)
  @ApiAllocateInventoryDocs()
  async allocateInventory(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('allocationId', ParseUUIDPipe) allocationId: string,
    @Body() body: AllocateInventoryBodyDto,
  ) {
    const actor = toVerifiedActor(principal);
    return this.inventoryClient.allocateInventory(
      toAllocateInventoryGrpcRequest(actor, allocationId, body),
    );
  }

  // ---------------------------------------------------------------------------
  // [INVEN-010] POST /api/v1/admin/inventory/allocations/:allocationId/consume
  // ---------------------------------------------------------------------------
  @RequirePermissions(PERMISSIONS.INVENTORY_ALLOCATE)
  @Post(':allocationId/consume')
  @HttpCode(HttpStatus.OK)
  @ApiConsumeInventoryDocs()
  async consumeInventory(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('allocationId', ParseUUIDPipe) allocationId: string,
  ) {
    const actor = toVerifiedActor(principal);
    return this.inventoryClient.consumeInventory(
      toConsumeInventoryGrpcRequest(actor, allocationId),
    );
  }

  // ---------------------------------------------------------------------------
  // [INVEN-011] POST /api/v1/admin/inventory/allocations/:allocationId/release
  // ---------------------------------------------------------------------------
  @RequirePermissions(PERMISSIONS.INVENTORY_ALLOCATE)
  @Post(':allocationId/release')
  @HttpCode(HttpStatus.OK)
  @ApiReleaseInventoryDocs()
  async releaseInventory(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('allocationId', ParseUUIDPipe) allocationId: string,
    @Body() body: ReleaseInventoryBodyDto,
  ) {
    const actor = toVerifiedActor(principal);
    return this.inventoryClient.releaseInventory(
      toReleaseInventoryGrpcRequest(actor, allocationId, body),
    );
  }
}
