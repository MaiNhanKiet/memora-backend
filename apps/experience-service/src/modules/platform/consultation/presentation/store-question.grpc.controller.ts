import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  STORE_QUESTION_SERVICE_NAME,
  type AnswerStoreQuestionRequest,
  type GetStoreQuestionRequest,
  type ListStoreQuestionsRequest,
  type ListStoreQuestionsResponse,
  type StoreQuestion,
} from '@app/contracts';
import { ExperienceInternalGrpcAuthGuard } from '../../../../grpc/experience-internal-grpc-auth.guard';
import { StoreQuestionsUseCases } from '../application/store-questions.use-cases';

@Controller()
@UseGuards(ExperienceInternalGrpcAuthGuard)
export class StoreQuestionGrpcController {
  constructor(private readonly questions: StoreQuestionsUseCases) {}

  @GrpcMethod(STORE_QUESTION_SERVICE_NAME, 'ListStoreQuestions')
  list(
    request: ListStoreQuestionsRequest,
  ): Promise<ListStoreQuestionsResponse> {
    return this.questions.list(request);
  }

  @GrpcMethod(STORE_QUESTION_SERVICE_NAME, 'GetStoreQuestion')
  get(request: GetStoreQuestionRequest): Promise<StoreQuestion> {
    return this.questions.get(request);
  }

  @GrpcMethod(STORE_QUESTION_SERVICE_NAME, 'AnswerStoreQuestion')
  answer(request: AnswerStoreQuestionRequest): Promise<StoreQuestion> {
    return this.questions.answer(request);
  }
}
