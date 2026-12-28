import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  ORDER_SHORTAGE_SERVICE_NAME,
  SHORTAGE_STAFF_SERVICE_NAME,
  type MissingPart,
  type MissingRingPart,
  type OrderDetail,
  type PaginatedGrpcResult,
  type ShortageAnswerRequest,
  type ShortageChoiceRequest,
  type ShortageListRequest,
  type ShortageRequest,
  type SubstituteListResponse,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { CustomerShortagesUseCases } from '../application/customer-shortages.use-cases';
import { StaffShortagesUseCases } from '../application/staff-shortages.use-cases';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class ShortageGrpcController {
  constructor(
    private readonly customer: CustomerShortagesUseCases,
    private readonly staff: StaffShortagesUseCases,
  ) {}

  @GrpcMethod(ORDER_SHORTAGE_SERVICE_NAME, 'ListSubstitutes')
  listSubstitutes(request: ShortageRequest): Promise<SubstituteListResponse> {
    return this.customer.substitutes(request);
  }

  @GrpcMethod(ORDER_SHORTAGE_SERVICE_NAME, 'ChooseForShortage')
  chooseForShortage(request: ShortageChoiceRequest): Promise<OrderDetail> {
    return this.customer.choose(request);
  }

  @GrpcMethod(SHORTAGE_STAFF_SERVICE_NAME, 'ListShortages')
  listShortages(
    request: ShortageListRequest,
  ): Promise<PaginatedGrpcResult<MissingPart>> {
    return this.staff.list(request);
  }

  @GrpcMethod(SHORTAGE_STAFF_SERVICE_NAME, 'AnswerShortage')
  answerShortage(request: ShortageAnswerRequest): Promise<MissingRingPart> {
    return this.staff.answer(request);
  }
}
