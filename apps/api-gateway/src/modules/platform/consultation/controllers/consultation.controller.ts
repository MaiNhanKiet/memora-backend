import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { AuthenticatedPrincipal } from '@app/auth';
import { CurrentGuest } from '../../../../common/decorators/current-guest.decorator';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import {
  toActorFromUserOrGuest,
  toVerifiedActor,
} from '../../../../common/grpc/verified-actor';
import { IamGrpcClient } from '../../../iam/clients/iam-grpc.client';
import { ConsultationGrpcClient } from '../../clients/consultation-grpc.client';
import {
  ApiClaimGuestAiConversationsDocs,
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

/** Longest guest session token accepted before asking IAM (the token is opaque to the Gateway). */
const MAX_GUEST_SESSION_TOKEN_LENGTH = 4096;

@ApiTags('platform-consultation')
@Controller('ai/conversations')
export class ConsultationController {
  constructor(
    private readonly consultationClient: ConsultationGrpcClient,
    private readonly iam: IamGrpcClient,
  ) {}

  // [AI-005] POST /api/v1/ai/conversations/claim-guest (Bearer required, no @AllowGuest)
  @Post('claim-guest')
  @HttpCode(HttpStatus.OK)
  @ApiClaimGuestAiConversationsDocs()
  async claimGuestConversations(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @Headers('x-guest-session') guestSessionToken: string | undefined,
  ) {
    // The user comes from the Bearer token (JwtAuthGuard). With a Bearer token the guard does not
    // look at X-Guest-Session, so the guest token is validated here through IAM, like the guard
    // does for guest routes; only the session id IAM returns is sent on (D-P-17).
    const actor = toVerifiedActor(user);
    const token = guestSessionToken?.trim() ?? '';
    if (token === '' || token.length > MAX_GUEST_SESSION_TOKEN_LENGTH) {
      throw new BadRequestException('GUEST_SESSION_REQUIRED');
    }
    let guestSessionId: string;
    try {
      guestSessionId = (await this.iam.validateGuestSession(token))
        .guestSessionId;
    } catch (error: unknown) {
      if (error instanceof HttpException && error.getStatus() === 401) {
        throw new UnauthorizedException('GUEST_SESSION_INVALID');
      }
      throw error;
    }
    return this.consultationClient.claimGuestAiConversations({
      actor,
      guestSessionId,
    });
  }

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
