import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import type {
  CreateRefundPayoutRequest,
  GetPayoutWalletBalanceRequest,
  ListRefundPayoutsRequest,
  ListRefundPayoutsResponse,
  PayoutWalletBalance,
  ListRefundDestinationsRequest,
  ListRefundDestinationsResponse,
  PreviewRefundPayoutRequest,
  RefreshRefundPayoutRequest,
  RefundPayoutPreview,
  RefundPayoutView,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { RefundDestinationsUseCases } from '../application/refund-destinations.use-cases';
import { RefundPayoutUseCases } from '../application/refund-payout.use-cases';

/** C3 (WP10) thin gRPC adapter. Actor parsing and resource checks live in the use cases. */
@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class RefundPayoutsGrpcController {
  constructor(
    private readonly destinations: RefundDestinationsUseCases,
    private readonly payouts: RefundPayoutUseCases,
  ) {}

  @GrpcMethod('OrderingService', 'ListMyRefundDestinations')
  listMyRefundDestinations(
    request: ListRefundDestinationsRequest,
  ): Promise<ListRefundDestinationsResponse> {
    return this.destinations.listForCustomer(request);
  }

  @GrpcMethod('OrderingService', 'ListRefundDestinations')
  listRefundDestinations(
    request: ListRefundDestinationsRequest,
  ): Promise<ListRefundDestinationsResponse> {
    return this.destinations.listForStaff(request);
  }

  @GrpcMethod('OrderingService', 'PreviewRefundPayout')
  previewRefundPayout(
    request: PreviewRefundPayoutRequest,
  ): Promise<RefundPayoutPreview> {
    return this.payouts.preview(request);
  }

  @GrpcMethod('OrderingService', 'CreateRefundPayout')
  createRefundPayout(
    request: CreateRefundPayoutRequest,
  ): Promise<RefundPayoutView> {
    return this.payouts.create(request);
  }

  @GrpcMethod('OrderingService', 'RefreshRefundPayout')
  refreshRefundPayout(
    request: RefreshRefundPayoutRequest,
  ): Promise<RefundPayoutView> {
    return this.payouts.refresh(request);
  }

  @GrpcMethod('OrderingService', 'GetPayoutWalletBalance')
  getPayoutWalletBalance(
    request: GetPayoutWalletBalanceRequest,
  ): Promise<PayoutWalletBalance> {
    return this.payouts.walletBalance(request);
  }

  @GrpcMethod('OrderingService', 'ListRefundPayouts')
  listRefundPayouts(
    request: ListRefundPayoutsRequest,
  ): Promise<ListRefundPayoutsResponse> {
    return this.payouts.listPayouts(request);
  }
}
