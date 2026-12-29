import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  ORDER_PAYMENT_SERVICE_NAME,
  type DepositOpenRequest,
  type DepositPayment,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { BalanceUseCases } from '../application/balance.use-cases';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class BalanceGrpcController {
  constructor(private readonly balances: BalanceUseCases) {}

  @GrpcMethod(ORDER_PAYMENT_SERVICE_NAME, 'OpenBalance')
  openBalance(request: DepositOpenRequest): Promise<DepositPayment> {
    return this.balances.openForCustomer(request);
  }
}
