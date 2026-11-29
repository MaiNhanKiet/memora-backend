import {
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
import type { AuthenticatedPrincipal } from '@app/auth';
import { CurrentGuest } from '../../../../common/decorators/current-guest.decorator';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import { toActorFromUserOrGuest } from '../../../../common/grpc/verified-actor';
import { ConsultationGrpcClient } from '../../clients/consultation-grpc.client';
import {
  ApiCreateAiConversationDocs,
  ApiListAiConversationsDocs,
  ApiListAiMessagesDocs,
  ApiSendAiMessageDocs,
} from '../docs/consultation.swagger';
import {
  CreateAiConversationBodyDto,
  CursorPageQueryDto,
  SendAiMessageBodyDto,
} from '../dto/consultation.dto';
import {
  toListAiConversationsHttp,
  toListAiMessagesHttp,
  toSendAiMessageHttp,
} from '../mappers/consultation-http.mapper';

@ApiTags('platform-consultation')
@Controller('ai/conversations')
export class ConsultationController {
  constructor(private readonly consultationClient: ConsultationGrpcClient) {}

  // [AI-001] POST /api/v1/ai/conversations
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiCreateAiConversationDocs()
  createConversation(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Body() body: CreateAiConversationBodyDto,
  ) {
    return this.consultationClient.createAiConversation({
      actor: toActorFromUserOrGuest(user, guest),
      title: body.title,
    });
  }

  // [AI-004] GET /api/v1/ai/conversations (signed-in user or anonymous guest session)
  @Get()
  @ApiListAiConversationsDocs()
  async listConversations(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Query() query: CursorPageQueryDto,
  ) {
    const response = await this.consultationClient.listAiConversations({
      actor: toActorFromUserOrGuest(user, guest),
      cursor: query.cursor,
      limit: query.limit,
    });
    return toListAiConversationsHttp(response);
  }

  // [AI-002] POST /api/v1/ai/conversations/:conversationId/messages
  @Post(':conversationId/messages')
  @HttpCode(HttpStatus.CREATED)
  @ApiSendAiMessageDocs()
  async sendMessage(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @Body() body: SendAiMessageBodyDto,
  ) {
    const response = await this.consultationClient.sendAiMessage({
      actor: toActorFromUserOrGuest(user, guest),
      conversationId,
      question: body.question,
      language: body.language,
      ...(body.templateId === undefined ? {} : { templateId: body.templateId }),
    });
    return toSendAiMessageHttp(response);
  }

  // [AI-003] GET /api/v1/ai/conversations/:conversationId/messages
  @Get(':conversationId/messages')
  @ApiListAiMessagesDocs()
  async listMessages(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @Query() query: CursorPageQueryDto,
  ) {
    const response = await this.consultationClient.listAiMessages({
      actor: toActorFromUserOrGuest(user, guest),
      conversationId,
      cursor: query.cursor,
      limit: query.limit,
    });
    return toListAiMessagesHttp(response);
  }
}
