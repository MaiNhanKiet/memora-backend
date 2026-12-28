import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import { SuccessResponse } from '@app/common';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { toGrpcPagination } from '../../../../common/mappers/grpc-pagination.mapper';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { InventoryGrpcClient } from '../../clients/inventory-grpc.client';
import {
  ApiAdjustStockDocs,
  ApiBlockStockLotDocs,
  ApiListStockLotsDocs,
  ApiListStockMovementsDocs,
  ApiReceiveStockLotDocs,
  ApiUnblockStockLotDocs,
} from '../docs/admin-stock.swagger';
import {
  AdjustStockBodyDto,
  BlockStockLotBodyDto,
  ListStockLotsQueryDto,
  ListStockMovementsQueryDto,
  ReceiveStockLotBodyDto,
  StockLotParamDto,
  UnblockStockLotBodyDto,
  type StockLotDto,
  type StockMovementDto,
} from '../dto/stock.dto';
import {
  toStockLotDto,
  toStockMovementDto,
} from '../mappers/stock-http.mapper';

@ApiTags('commerce-admin-inventory')
@Controller('admin/inventory')
export class AdminStockController {
  constructor(private readonly inventory: InventoryGrpcClient) {}

  @Get('stock-lots')
  @RequirePermissions(PERMISSIONS.INVENTORY_MANAGE)
  @Header('Cache-Control', 'private, no-store')
  @ApiListStockLotsDocs()
  async listStockLots(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: ListStockLotsQueryDto,
  ): Promise<SuccessResponse<StockLotDto[]>> {
    const { data = [], pagination } = await this.inventory.listStockLots({
      actor: toVerifiedActor(user),
      pagination: toGrpcPagination(query),
      kind: query.kind,
      ringVariantId: query.ringVariantId,
      gemstoneId: query.gemstoneId,
      status: query.status,
      search: query.search,
    });
    return toPaginatedSuccessResponse({
      data: data.map(toStockLotDto),
      pagination,
    });
  }

  @Post('stock-lots')
  @RequirePermissions(PERMISSIONS.INVENTORY_MANAGE)
  @ApiReceiveStockLotDocs()
  async receiveStockLot(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() body: ReceiveStockLotBodyDto,
  ): Promise<StockLotDto> {
    const lot = await this.inventory.receiveStockLot({
      actor: toVerifiedActor(user),
      ringVariantId: body.ringVariantId,
      gemstoneId: body.gemstoneId,
      quantity: body.quantity,
      lotCode: body.lotCode,
      unitCostVnd: body.unitCostVnd?.toString(),
      supplierName: body.supplierName,
      receivedAt: body.receivedAt,
    });
    return toStockLotDto(lot);
  }

  @Post('stock-lots/:lotId/block')
  @RequirePermissions(PERMISSIONS.INVENTORY_MANAGE)
  @HttpCode(HttpStatus.OK)
  @ApiBlockStockLotDocs()
  async blockStockLot(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { lotId }: StockLotParamDto,
    @Body() { reason }: BlockStockLotBodyDto,
  ): Promise<StockLotDto> {
    const lot = await this.inventory.blockStockLot({
      actor: toVerifiedActor(user),
      lotId,
      reason,
    });
    return toStockLotDto(lot);
  }

  @Post('stock-lots/:lotId/unblock')
  @RequirePermissions(PERMISSIONS.INVENTORY_MANAGE)
  @HttpCode(HttpStatus.OK)
  @ApiUnblockStockLotDocs()
  async unblockStockLot(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { lotId }: StockLotParamDto,
    @Body() { reason }: UnblockStockLotBodyDto,
  ): Promise<StockLotDto> {
    const lot = await this.inventory.unblockStockLot({
      actor: toVerifiedActor(user),
      lotId,
      reason,
    });
    return toStockLotDto(lot);
  }

  @Get('movements')
  @RequirePermissions(PERMISSIONS.INVENTORY_MANAGE)
  @Header('Cache-Control', 'private, no-store')
  @ApiListStockMovementsDocs()
  async listStockMovements(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: ListStockMovementsQueryDto,
  ): Promise<SuccessResponse<StockMovementDto[]>> {
    const { data = [], pagination } = await this.inventory.listStockMovements({
      actor: toVerifiedActor(user),
      pagination: toGrpcPagination(query),
      lotId: query.lotId,
      ringVariantId: query.ringVariantId,
      gemstoneId: query.gemstoneId,
      movementType: query.movementType,
      fromDate: query.fromDate,
      toDate: query.toDate,
    });
    return toPaginatedSuccessResponse({
      data: data.map(toStockMovementDto),
      pagination,
    });
  }

  @Post('adjustments')
  @RequirePermissions(PERMISSIONS.INVENTORY_MANAGE)
  @HttpCode(HttpStatus.OK)
  @ApiAdjustStockDocs()
  async adjustStock(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() { lotId, quantityChange, reason }: AdjustStockBodyDto,
  ): Promise<StockLotDto> {
    const lot = await this.inventory.adjustStockLot({
      actor: toVerifiedActor(user),
      lotId,
      quantityChange,
      reason,
    });
    return toStockLotDto(lot);
  }
}
