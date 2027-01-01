import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import type { SuccessResponse } from '@app/common';
import { PERMISSIONS, type StoreQuestion } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { ConsultationGrpcClient } from '../../clients/consultation-grpc.client';
import {
  ApiAnswerStoreQuestionDocs,
  ApiGetStoreQuestionDocs,
  ApiListStoreQuestionsDocs,
} from '../docs/store-questions.swagger';
import {
  AnswerStoreQuestionBodyDto,
  ListStoreQuestionsQueryDto,
  StoreQuestionParamDto,
  type StoreQuestionDetailDto,
  type StoreQuestionDto,
} from '../dto/store-questions.dto';
import { StoreQuestionPeople, type Person } from '../people';

/** What the advice chat could not answer. */
@ApiTags('store-questions')
@Controller('admin/store-questions')
@RequirePermissions(PERMISSIONS.KNOWLEDGE_MANAGE)
export class StoreQuestionsController {
  constructor(
    private readonly consultation: ConsultationGrpcClient,
    private readonly people: StoreQuestionPeople,
  ) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ApiListStoreQuestionsDocs()
  async list(
    @Query() { status, page, limit }: ListStoreQuestionsQueryDto,
  ): Promise<SuccessResponse<StoreQuestionDto[]>> {
    const { items = [], total = 0 } =
      await this.consultation.listStoreQuestions({ status, page, limit });
    const people = await this.people.of(...items);
    return toPaginatedSuccessResponse({
      data: items.map((item) => toStoreQuestionDto(item, people)),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  }

  @Get(':questionId')
  @Header('Cache-Control', 'private, no-store')
  @ApiGetStoreQuestionDocs()
  async get(
    @Param() { questionId }: StoreQuestionParamDto,
  ): Promise<StoreQuestionDetailDto> {
    return this.detail(
      await this.consultation.getStoreQuestion({ questionId }),
    );
  }

  @Post(':questionId/answer')
  @HttpCode(HttpStatus.OK)
  @ApiAnswerStoreQuestionDocs()
  async answer(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { questionId }: StoreQuestionParamDto,
    @Body() { answer }: AnswerStoreQuestionBodyDto,
  ): Promise<StoreQuestionDetailDto> {
    return this.detail(
      await this.consultation.answerStoreQuestion({
        actor: toVerifiedActor(user),
        questionId,
        answer,
      }),
    );
  }

  private async detail(
    question: StoreQuestion,
  ): Promise<StoreQuestionDetailDto> {
    return {
      ...toStoreQuestionDto(question, await this.people.of(question)),
      earlierMessages: question.earlierMessages ?? [],
    };
  }
}

function toStoreQuestionDto(
  item: StoreQuestion,
  people: ReadonlyMap<string, Person>,
): StoreQuestionDto {
  const customer = people.get(item.customerUserId);
  return {
    id: item.id,
    question: item.question,
    status: item.status,
    askedAt: item.askedAt,
    customer: {
      userId: item.customerUserId,
      name: customer?.name ?? null,
      phone: customer?.phone || null,
      email: customer?.email || null,
    },
    answer: item.answer ?? null,
    answeredByName: people.get(item.answeredByUserId ?? '')?.name ?? null,
    answeredAt: item.answeredAt ?? null,
  };
}
