import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  CONSULTATION_SERVICE_NAME,
  type AiMessageItem,
  type AskStoreRequest,
  type ClaimGuestAiConversationsRequest,
  type ClaimGuestAiConversationsResponse,
  type CreateAiConversationRequest,
  type CreateAiConversationResponse,
  type ListAiConversationsRequest,
  type ListAiConversationsResponse,
  type ListAiMessagesRequest,
  type ListAiMessagesResponse,
  type SendAiMessageRequest,
  type SendAiMessageResponse,
} from '@app/contracts';
import { ExperienceInternalGrpcAuthGuard } from '../../../../grpc/experience-internal-grpc-auth.guard';
import { ConsultationService } from '../application/consultation.service';
import { StoreQuestionsUseCases } from '../application/store-questions.use-cases';

@Controller()
@UseGuards(ExperienceInternalGrpcAuthGuard)
export class ConsultationGrpcController {
  constructor(
    private readonly consultation: ConsultationService,
    private readonly storeQuestions: StoreQuestionsUseCases,
  ) {}

  @GrpcMethod(CONSULTATION_SERVICE_NAME, 'CreateAiConversation')
  createAiConversation(
    request: CreateAiConversationRequest,
  ): Promise<CreateAiConversationResponse> {
    return this.consultation.createConversation(request);
  }

  @GrpcMethod(CONSULTATION_SERVICE_NAME, 'SendAiMessage')
  sendAiMessage(request: SendAiMessageRequest): Promise<SendAiMessageResponse> {
    return this.consultation.sendMessage(request);
  }

  @GrpcMethod(CONSULTATION_SERVICE_NAME, 'ListAiMessages')
  listAiMessages(
    request: ListAiMessagesRequest,
  ): Promise<ListAiMessagesResponse> {
    return this.consultation.listMessages(request);
  }

  @GrpcMethod(CONSULTATION_SERVICE_NAME, 'ListAiConversations')
  listAiConversations(
    request: ListAiConversationsRequest,
  ): Promise<ListAiConversationsResponse> {
    return this.consultation.listConversations(request);
  }

  @GrpcMethod(CONSULTATION_SERVICE_NAME, 'ClaimGuestAiConversations')
  claimGuestAiConversations(
    request: ClaimGuestAiConversationsRequest,
  ): Promise<ClaimGuestAiConversationsResponse> {
    return this.consultation.claimGuestConversations(request);
  }

  @GrpcMethod(CONSULTATION_SERVICE_NAME, 'AskStore')
  askStore(request: AskStoreRequest): Promise<AiMessageItem> {
    return this.storeQuestions.ask(request);
  }
}
