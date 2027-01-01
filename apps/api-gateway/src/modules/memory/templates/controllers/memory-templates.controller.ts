import { Controller, Get, Header } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { AuthenticatedPrincipal } from '@app/auth';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { MemoryGrpcClient } from '../../clients/memory-grpc.client';
import { ApiListActiveTemplatesDocs } from '../docs/memory-templates.swagger';
import type { MemoryTemplateOptionDto } from '../dto/memory-templates.dto';
import { toTemplateOptionDto } from '../mappers/memory-templates-http.mapper';

@ApiTags('memory-cards')
@Controller('memory/templates')
export class MemoryTemplatesController {
  constructor(private readonly memories: MemoryGrpcClient) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ApiListActiveTemplatesDocs()
  async list(
    @CurrentUser() user: AuthenticatedPrincipal,
  ): Promise<MemoryTemplateOptionDto[]> {
    const { items = [] } = await this.memories.activeTemplates({
      actor: toVerifiedActor(user),
    });
    return items.map(toTemplateOptionDto);
  }
}
