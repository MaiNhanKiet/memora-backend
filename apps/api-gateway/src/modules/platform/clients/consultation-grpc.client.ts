import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  ERROR_CODES,
  isRecord,
  readErrorReasons,
  type ErrorCode,
} from '@app/common';
import {
  CONSULTATION_ERROR_CODES,
  CONSULTATION_SERVICE_NAME,
  EXPERIENCE_PACKAGE,
  STORE_QUESTION_SERVICE_NAME,
  type AiMessageItem,
  type AnswerStoreQuestionRequest,
  type AskStoreRequest,
  type ClaimGuestAiConversationsRequest,
  type ClaimGuestAiConversationsResponse,
  type ConsultationErrorCode,
  type ConsultationServiceClient,
  type CreateAiConversationRequest,
  type CreateAiConversationResponse,
  type GetStoreQuestionRequest,
  type ListAiConversationsRequest,
  type ListAiConversationsResponse,
  type ListAiMessagesRequest,
  type ListAiMessagesResponse,
  type ListStoreQuestionsRequest,
  type ListStoreQuestionsResponse,
  type SendAiMessageRequest,
  type SendAiMessageResponse,
  type StoreQuestion,
  type StoreQuestionServiceClient,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

export const EXPERIENCE_CONSULTATION_GRPC_CLIENT =
  'EXPERIENCE_CONSULTATION_GRPC_CLIENT';

export function experienceConsultationGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: EXPERIENCE_CONSULTATION_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.experienceGrpcUrl',
    protoPackage: EXPERIENCE_PACKAGE,
    protoFile: 'experience/v1/consultation.proto',
    optional: true,
  });
}

/**
 * Safety net only: Experience enforces the turn budget (EXPERIENCE_CONSULTATION_TURN_BUDGET_MS,
 * default 20 s per NFR-P-01, at most 90 s) and answers 504 itself; this covers the largest
 * allowed budget plus storage.
 */
export const SEND_AI_MESSAGE_TIMEOUT_MS = 95_000;

const CONSULTATION_HTTP: Record<
  ConsultationErrorCode,
  { status: HttpStatus; code: ErrorCode }
> = {
  CONVERSATION_NOT_FOUND: {
    status: HttpStatus.NOT_FOUND,
    code: ERROR_CODES.NOT_FOUND,
  },
  CONSULTATION_RATE_LIMITED: {
    status: HttpStatus.TOO_MANY_REQUESTS,
    code: ERROR_CODES.TOO_MANY_REQUESTS,
  },
  CONSULTATION_UNAVAILABLE: {
    status: HttpStatus.SERVICE_UNAVAILABLE,
    code: ERROR_CODES.SERVICE_UNAVAILABLE,
  },
  CONSULTATION_TIMEOUT: {
    status: HttpStatus.GATEWAY_TIMEOUT,
    code: ERROR_CODES.GATEWAY_TIMEOUT,
  },
};

/** The consultation code Experience puts in the gRPC status message, if any. */
export function readConsultationCode(
  error: unknown,
): ConsultationErrorCode | undefined {
  if (!isRecord(error)) {
    return undefined;
  }
  const detail =
    typeof error.details === 'string' ? error.details : error.message;
  return CONSULTATION_ERROR_CODES.find(
    (code) => typeof detail === 'string' && detail.includes(code),
  );
}

@Injectable()
export class ConsultationGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private consultationService!: ConsultationServiceClient;
  private storeQuestions!: StoreQuestionServiceClient;

  constructor(
    @Inject(EXPERIENCE_CONSULTATION_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.experienceInternalGrpcSecret', {
      optional: true,
    });
  }

  onModuleInit(): void {
    this.consultationService =
      this.grpcClient.getService<ConsultationServiceClient>(
        CONSULTATION_SERVICE_NAME,
      );
    this.storeQuestions = this.grpcClient.getService(
      STORE_QUESTION_SERVICE_NAME,
    );
  }

  /**
   * Keeps the stable consultation code as the message. The global filter keeps
   * 4xx messages as they are and replaces 5xx ones with its safe text.
   */
  protected override mapError(error: unknown): HttpException {
    const code = readConsultationCode(error);
    if (code === undefined) {
      return super.mapError(error);
    }
    const mapped = CONSULTATION_HTTP[code];
    const details = isRecord(error) ? readErrorReasons(error.metadata) : [];
    return new HttpException(
      {
        statusCode: mapped.status,
        code: mapped.code,
        message: code,
        ...(details.length > 0 && { details }),
      },
      mapped.status,
    );
  }

  createAiConversation(
    request: CreateAiConversationRequest,
  ): Promise<CreateAiConversationResponse> {
    return this.unary((metadata) =>
      this.consultationService.createAiConversation(request, metadata),
    );
  }

  sendAiMessage(request: SendAiMessageRequest): Promise<SendAiMessageResponse> {
    return this.unary(
      (metadata) => this.consultationService.sendAiMessage(request, metadata),
      SEND_AI_MESSAGE_TIMEOUT_MS,
    );
  }

  listAiMessages(
    request: ListAiMessagesRequest,
  ): Promise<ListAiMessagesResponse> {
    return this.unary((metadata) =>
      this.consultationService.listAiMessages(request, metadata),
    );
  }

  listAiConversations(
    request: ListAiConversationsRequest,
  ): Promise<ListAiConversationsResponse> {
    return this.unary((metadata) =>
      this.consultationService.listAiConversations(request, metadata),
    );
  }

  claimGuestAiConversations(
    request: ClaimGuestAiConversationsRequest,
  ): Promise<ClaimGuestAiConversationsResponse> {
    return this.unary((metadata) =>
      this.consultationService.claimGuestAiConversations(request, metadata),
    );
  }

  askStore(request: AskStoreRequest): Promise<AiMessageItem> {
    return this.unary((metadata) =>
      this.consultationService.askStore(request, metadata),
    );
  }

  listStoreQuestions(
    request: ListStoreQuestionsRequest,
  ): Promise<ListStoreQuestionsResponse> {
    return this.unary((metadata) =>
      this.storeQuestions.listStoreQuestions(request, metadata),
    );
  }

  getStoreQuestion(request: GetStoreQuestionRequest): Promise<StoreQuestion> {
    return this.unary((metadata) =>
      this.storeQuestions.getStoreQuestion(request, metadata),
    );
  }

  answerStoreQuestion(
    request: AnswerStoreQuestionRequest,
  ): Promise<StoreQuestion> {
    return this.unary((metadata) =>
      this.storeQuestions.answerStoreQuestion(request, metadata),
    );
  }
}
