import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { WorkshopBlanksGrpcClient } from '../../clients/workshop-blanks-grpc.client';
import {
  ApiReleaseAllocationDocs,
  ApiScrapAllocationDocs,
} from '../docs/allocations.swagger';
import {
  AllocationParamDto,
  ReleaseAllocationBodyDto,
  ScrapAllocationBodyDto,
  type RingStockDto,
} from '../dto/allocations.dto';
import { toRingStockDto } from '../mappers/allocations-http.mapper';

@ApiTags('commerce-admin-inventory')
@Controller('admin/inventory/allocations')
@RequirePermissions(PERMISSIONS.INVENTORY_MANAGE)
export class AdminAllocationsController {
  constructor(private readonly inventory: WorkshopBlanksGrpcClient) {}

  @Post(':allocationId/scrap')
  @HttpCode(HttpStatus.OK)
  @ApiScrapAllocationDocs()
  async scrap(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { allocationId }: AllocationParamDto,
    @Body() { quantity, reason }: ScrapAllocationBodyDto,
  ): Promise<RingStockDto> {
    return toRingStockDto(
      await this.inventory.scrapAllocation({
        actor: toVerifiedActor(user),
        allocationId,
        quantity,
        reason,
      }),
    );
  }

  @Post(':allocationId/release')
  @HttpCode(HttpStatus.OK)
  @ApiReleaseAllocationDocs()
  async release(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { allocationId }: AllocationParamDto,
    @Body() { reason, damagedQuantity }: ReleaseAllocationBodyDto,
  ): Promise<RingStockDto> {
    return toRingStockDto(
      await this.inventory.releaseAllocation({
        actor: toVerifiedActor(user),
        allocationId,
        reason,
        damagedQuantity,
      }),
    );
  }
}
