import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  PERSONALIZATION_POLICY_SERVICE_NAME,
  type CurrentPolicies,
  type PolicyServiceHandler,
} from '@app/contracts';
import { OperationsInternalGrpcAuthGuard } from '../../../../grpc/operations-internal-grpc-auth.guard';
import { GetCurrentPoliciesUseCase } from '../application/get-current-policies.use-case';

/** Thin gRPC adapter. Public read: no actor, the internal caller is still verified. */
@Controller()
@UseGuards(OperationsInternalGrpcAuthGuard)
export class PolicyGrpcController implements PolicyServiceHandler {
  constructor(
    private readonly getCurrentPoliciesUseCase: GetCurrentPoliciesUseCase,
  ) {}

  @GrpcMethod(PERSONALIZATION_POLICY_SERVICE_NAME, 'GetCurrentPolicies')
  getCurrentPolicies(): Promise<CurrentPolicies> {
    return Promise.resolve(this.getCurrentPoliciesUseCase.execute());
  }
}
