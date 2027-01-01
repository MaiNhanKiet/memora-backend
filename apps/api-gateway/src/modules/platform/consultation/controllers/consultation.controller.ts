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
import { ApiAllowGuest } from '../../../../common/docs/api-allow-guest';
import { CurrentGuest } from '../../../../common/decorators/current-guest.decorator';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import { toActorFromUserOrGuest } from '../../../../common/grpc/verified-actor';
import { IamGrpcClient } from '../../../iam/clients/iam-grpc.client';
import { ConsultationGrpcClient } from '../../clients/consultation-grpc.client';
import {
  ApiAskStoreDocs,
  ApiClaimGuestAiConversationsDocs,
  ApiCreateAiConversationDocs,
  ApiListAiConversationsDocs,
  ApiListAiMessagesDocs,
  ApiSendAiMessageDocs,
} from '../docs/consultation.swagger';
import {
  AskStoreBodyDto,
  CreateAiConversationBodyDto,
  CursorPageQueryDto,
  SendAiMessageBodyDto,
  type AiMessageItemDto,
  type ClaimGuestAiConversationsResponseDto,
} from '../dto/consultation.dto';
import {
  toAiMessageItemDto,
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

  // [AI-005] POST /api/v1/ai/conversations/claim-guest
  /** A guest session alone cannot claim: it needs the account or the verified guest to move to. */
  @Post('claim-guest')
  @HttpCode(HttpStatus.OK)
  @ApiAllowGuest({ verified: true })
  @ApiClaimGuestAiConversationsDocs()
  async claimGuestConversations(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Headers('x-guest-session') guestSessionToken: string | undefined,
  ): Promise<ClaimGuestAiConversationsResponseDto> {
    // The new owner comes from the guard, which then does not look at X-Guest-Session. So IAM checks
    // that token here; only the session id IAM returns is sent on (D-P-17).
    const actor = toActorFromUserOrGuest(user, guest);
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
    const { claimedCount = 0 } =
      await this.consultationClient.claimGuestAiConversations({
        actor,
        guestSessionId,
      });
    return { claimedCount };
  }

  // [AI-001] POST /api/v1/ai/conversations
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiAllowGuest({ session: true, verified: true })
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

  // [AI-004] GET /api/v1/ai/conversations
  @Get()
  @ApiAllowGuest({ session: true, verified: true })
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
  @ApiAllowGuest({ session: true, verified: true })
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

  // [AI-006] POST /api/v1/ai/conversations/:conversationId/store-questions
  /** Not for a guest session alone: the Manager has to know who asks. */
  @Post(':conversationId/store-questions')
  @HttpCode(HttpStatus.CREATED)
  @ApiAllowGuest({ verified: true })
  @ApiAskStoreDocs()
  async askStore(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @Body() { question }: AskStoreBodyDto,
  ): Promise<AiMessageItemDto> {
    return toAiMessageItemDto(
      await this.consultationClient.askStore({
        actor: toActorFromUserOrGuest(user, guest),
        conversationId,
        question,
      }),
    );
  }

  // [AI-003] GET /api/v1/ai/conversations/:conversationId/messages
  @Get(':conversationId/messages')
  @ApiAllowGuest({ session: true, verified: true })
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
