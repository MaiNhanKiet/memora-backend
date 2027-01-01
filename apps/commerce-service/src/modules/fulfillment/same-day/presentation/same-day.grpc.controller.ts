import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  DELIVERY_REQUEST_SERVICE_NAME,
  type DeliveryRequestServiceHandler,
  type SameDayDecideRequest,
  type SameDayDecision,
  type SameDayPlan,
  type SameDayPlanRequest,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { SameDayUseCases } from '../application/same-day.use-cases';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class SameDayGrpcController implements Pick<
  DeliveryRequestServiceHandler,
  'getSameDayPlan' | 'decideSameDayRequests'
> {
  constructor(private readonly requests: SameDayUseCases) {}

  @GrpcMethod(DELIVERY_REQUEST_SERVICE_NAME, 'GetSameDayPlan')
  getSameDayPlan(request: SameDayPlanRequest): Promise<SameDayPlan> {
    return this.requests.plan(request);
  }

  @GrpcMethod(DELIVERY_REQUEST_SERVICE_NAME, 'DecideSameDayRequests')
  decideSameDayRequests(
    request: SameDayDecideRequest,
  ): Promise<SameDayDecision> {
    return this.requests.decide(request);
  }
}
