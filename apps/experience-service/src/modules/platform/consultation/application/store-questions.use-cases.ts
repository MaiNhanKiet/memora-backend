import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  STORE_QUESTION_MAX_LENGTH,
  type AiMessageItem,
  type AnswerStoreQuestionRequest,
  type AskStoreRequest,
  type EnqueueNotificationRequest,
  type GetStoreQuestionRequest,
  type ListStoreQuestionsRequest,
  type ListStoreQuestionsResponse,
  type StoreQuestion,
} from '@app/contracts';
import { SendNotificationUseCase } from '../../notifications/application/send-notification.use-case';
import {
  storeQuestionAnswered,
  storeQuestionNotFound,
} from './consultation.errors';
import { StoreQuestions, type StoreQuestionRecord } from './consultation.ports';
import { ConsultationService } from './consultation.service';

/** What a Manager reads to understand the question. */
const EARLIER_MESSAGES = 20;

/** MF01: what the assistant cannot answer goes to a Manager, and the answer comes back into the chat. */
@Injectable()
export class StoreQuestionsUseCases {
  private readonly logger = new Logger(StoreQuestionsUseCases.name);

  constructor(
    private readonly consultation: ConsultationService,
    private readonly questions: StoreQuestions,
    private readonly notifications: SendNotificationUseCase,
  ) {}

  /** AI-006. */
  async ask(request: AskStoreRequest): Promise<AiMessageItem> {
    const { questionId, text, askedAt } =
      await this.consultation.keepForStore(request);
    await this.notify({
      eventKey: `store-question:${questionId}`,
      notificationType: 'STORE_QUESTION_RECEIVED',
      roleCode: 'MANAGER',
      variables: { actionPath: `/admin/store-questions/${questionId}` },
    });
    return {
      id: questionId,
      role: 'USER',
      content: text,
      references: [],
      createdAt: askedAt.toISOString(),
      storeQuestionStatus: 'WAITING',
    };
  }

  async list({
    status,
    page,
    limit,
  }: ListStoreQuestionsRequest): Promise<ListStoreQuestionsResponse> {
    const { items, total } = await this.questions.list(status, page, limit);
    return { items: items.map(toAnswer), total };
  }

  async get({ questionId }: GetStoreQuestionRequest): Promise<StoreQuestion> {
    const question = isUUID(questionId)
      ? await this.questions.find(questionId)
      : null;
    if (question === null) throw storeQuestionNotFound();
    const earlier = await this.questions.earlierMessages(
      question.id,
      EARLIER_MESSAGES,
    );
    return {
      ...toAnswer(question),
      earlierMessages: earlier.map(({ role, content, createdAt }) => ({
        role,
        content,
        createdAt: createdAt.toISOString(),
      })),
    };
  }

  async answer({
    actor,
    questionId,
    answer,
  }: AnswerStoreQuestionRequest): Promise<StoreQuestion> {
    const { userId } = requireUserActor(parseVerifiedActor(actor));
    const text = (answer ?? '').trim();
    if (text === '' || text.length > STORE_QUESTION_MAX_LENGTH) {
      throw new BadRequestException('Answer must be 1..2000 characters');
    }
    const { id } = await this.get({ questionId });
    if (!(await this.questions.answer(id, text, userId))) {
      throw storeQuestionAnswered();
    }
    const answered = await this.get({ questionId: id });
    await this.notify({
      eventKey: `store-question:${id}:answered`,
      notificationType: 'STORE_QUESTION_ANSWERED',
      userId: answered.customerUserId,
      variables: { actionPath: `/consultation/${answered.conversationId}` },
    });
    return answered;
  }

  /** The question and the answer are kept already: both sides find them without the notice. */
  private async notify(request: EnqueueNotificationRequest): Promise<void> {
    try {
      await this.notifications.execute(request);
    } catch (error: unknown) {
      this.logger.warn(
        `${request.notificationType} was not sent: ${error instanceof Error ? error.name : 'unknown error'}`,
      );
    }
  }
}

function toAnswer({
  answer,
  askedAt,
  ...question
}: StoreQuestionRecord): StoreQuestion {
  return {
    ...question,
    askedAt: askedAt.toISOString(),
    ...(answer && {
      answer: answer.text,
      answeredByUserId: answer.byUserId,
      answeredAt: answer.at.toISOString(),
    }),
  };
}
