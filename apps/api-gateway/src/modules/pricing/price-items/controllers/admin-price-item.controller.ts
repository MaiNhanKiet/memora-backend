import { Body, Controller, Get, Header, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import { SuccessResponse } from '@app/common';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { toGrpcPagination } from '../../../../common/mappers/grpc-pagination.mapper';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { PricingGrpcClient } from '../../clients/pricing-grpc.client';
import {
  ApiCreatePriceItemDocs,
  ApiCreatePriceVersionDocs,
  ApiListPriceItemsDocs,
  ApiListPriceVersionsDocs,
} from '../docs/admin-price-item.swagger';
import {
  CreatePriceItemBodyDto,
  CreatePriceVersionBodyDto,
  ListPriceItemsQueryDto,
  ListPriceVersionsQueryDto,
  type PriceItemDto,
  type PriceVersionDto,
} from '../dto/price-item.dto';
import {
  toPriceItemDto,
  toPriceVersionDto,
} from '../mappers/price-item-http.mapper';

@ApiTags('commerce-admin-pricing')
@Controller('admin/pricing')
export class AdminPriceItemController {
  constructor(private readonly pricing: PricingGrpcClient) {}

  @Get('items')
  @RequirePermissions(PERMISSIONS.PRICE_MANAGE)
  @Header('Cache-Control', 'private, no-store')
  @ApiListPriceItemsDocs()
  async listPriceItems(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: ListPriceItemsQueryDto,
  ): Promise<SuccessResponse<PriceItemDto[]>> {
    const { data = [], pagination } = await this.pricing.listPriceItems({
      actor: toVerifiedActor(user),
      pagination: toGrpcPagination(query),
      priceType: query.priceType,
      ringTemplateId: query.templateId,
      search: query.search,
    });
    return toPaginatedSuccessResponse({
      data: data.map(toPriceItemDto),
      pagination,
    });
  }

  @Post('items')
  @RequirePermissions(PERMISSIONS.PRICE_MANAGE)
  @ApiCreatePriceItemDocs()
  async createPriceItem(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() body: CreatePriceItemBodyDto,
  ): Promise<PriceItemDto> {
    const item = await this.pricing.createPriceItem({
      actor: toVerifiedActor(user),
      priceType: body.priceType,
      materialId: body.materialId,
      ringTemplateId: body.ringTemplateId,
      ringVariantId: body.ringVariantId,
      gemstoneId: body.gemstoneId,
      engravingType: body.engravingType,
      amountVnd: body.amountVnd?.toString(),
      effectiveFrom: body.effectiveFrom,
    });
    return toPriceItemDto(item);
  }

  @Get('versions')
  @RequirePermissions(PERMISSIONS.PRICE_MANAGE)
  @Header('Cache-Control', 'private, no-store')
  @ApiListPriceVersionsDocs()
  async listPriceVersions(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: ListPriceVersionsQueryDto,
  ): Promise<SuccessResponse<PriceVersionDto[]>> {
    const { data = [], pagination } = await this.pricing.listPriceVersions({
      actor: toVerifiedActor(user),
      pagination: toGrpcPagination(query),
      priceItemId: query.priceItemId,
    });
    return toPaginatedSuccessResponse({
      data: data.map(toPriceVersionDto),
      pagination,
    });
  }

  @Post('versions')
  @RequirePermissions(PERMISSIONS.PRICE_MANAGE)
  @ApiCreatePriceVersionDocs()
  async createPriceVersion(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() body: CreatePriceVersionBodyDto,
  ): Promise<PriceVersionDto> {
    const version = await this.pricing.createPriceVersion({
      actor: toVerifiedActor(user),
      priceItemId: body.priceItemId,
      amountVnd: body.amountVnd.toString(),
      effectiveFrom: body.effectiveFrom,
    });
    return toPriceVersionDto(version);
  }
}
