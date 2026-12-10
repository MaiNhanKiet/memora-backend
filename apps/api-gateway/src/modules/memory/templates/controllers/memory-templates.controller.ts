import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Put,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '@app/auth';
import type { AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { MemoryGrpcClient } from '../../clients/memory-grpc.client';
import {
  ApiListActiveMemoryTemplatesDocs,
  ApiSetCardTemplateDocs,
} from '../docs/memory-templates.swagger';
import { SetCardTemplateBodyDto } from '../dto/memory-template.dto';
import { withCardTemplate } from '../mappers/memory-template-http.mapper';

/** MT-07 and MT-08: the customer picks a template for a card in the Memory editor. */
@ApiTags('Memory Templates')
@Controller('memory')
export class MemoryTemplatesController {
  constructor(private readonly memoryClient: MemoryGrpcClient) {}

  @Get('templates')
  @RequirePermissions(PERMISSIONS.MEMORY_MANAGE_OWN)
  @ApiListActiveMemoryTemplatesDocs()
  async listTemplates(@CurrentUser() principal: AuthenticatedPrincipal) {
    const res = await this.memoryClient.listActiveTemplates({
      actor: toVerifiedActor(principal),
    });
    return res.items ?? [];
  }

  @Put('cards/:cardId/template')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.MEMORY_MANAGE_OWN)
  @ApiSetCardTemplateDocs()
  async setCardTemplate(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('cardId', ParseUUIDPipe) cardId: string,
    @Body() body: SetCardTemplateBodyDto,
  ) {
    const res = await this.memoryClient.setCardTemplate({
      actor: toVerifiedActor(principal),
      cardId,
      templateId: body.templateId ?? undefined,
      templateVersion: body.templateVersion,
      signatureVisible: body.signatureVisible,
    });
    return withCardTemplate(res);
  }
}
