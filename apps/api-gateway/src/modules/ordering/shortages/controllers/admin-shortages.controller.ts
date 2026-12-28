import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import type { SuccessResponse } from '@app/common';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { toGrpcPagination } from '../../../../common/mappers/grpc-pagination.mapper';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { ShortagesGrpcClient } from '../../clients/shortages-grpc.client';
import {
  ApiAnswerShortageDocs,
  ApiListShortagesDocs,
} from '../docs/shortages.swagger';
import {
  AnswerShortageBodyDto,
  ListShortagesQueryDto,
} from '../dto/shortages.request.dto';
import type {
  MissingPartDto,
  MissingRingPartDto,
} from '../dto/shortages.response.dto';
import {
  toMissingPartDto,
  toMissingRingPartDto,
} from '../mappers/shortages-http.mapper';

@ApiTags('commerce-admin-inventory')
@Controller('admin/inventory/shortages')
@RequirePermissions(PERMISSIONS.INVENTORY_MANAGE)
export class AdminShortagesController {
  constructor(private readonly shortages: ShortagesGrpcClient) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ApiListShortagesDocs()
  async list(
    @Query() query: ListShortagesQueryDto,
  ): Promise<SuccessResponse<MissingPartDto[]>> {
    const { data = [], pagination } = await this.shortages.listShortages({
      pagination: toGrpcPagination(query),
      kind: query.kind,
    });
    return toPaginatedSuccessResponse({
      data: data.map(toMissingPartDto),
      pagination,
    });
  }

  @Put(':shortageId/answer')
  @ApiAnswerShortageDocs()
  async answer(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('shortageId', ParseUUIDPipe) shortageId: string,
    @Body() body: AnswerShortageBodyDto,
  ): Promise<MissingRingPartDto> {
    return toMissingRingPartDto(
      await this.shortages.answerShortage({
        actor: toVerifiedActor(user),
        shortageId,
        expectedAt: body.expectedAt ?? undefined,
        unavailable: body.unavailable ?? false,
        note: body.note ?? undefined,
      }),
    );
  }
}
