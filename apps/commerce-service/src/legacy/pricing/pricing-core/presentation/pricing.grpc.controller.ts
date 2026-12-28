import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import type {
  ActivatePricingRuleRequest,
  ArchivePricingRuleRequest,
  DeletePricingRuleRequest,
  DeletePricingRuleResponse,
  GetActiveFeeRequest,
  GetActiveFeeResponse,
  ApprovePriceVersionRequest,
  CreatePriceItemRequest,
  CreatePriceVersionRequest,
  CreatePricingRuleRequest,
  EstimatePriceRequest,
  EstimatePriceResponse,
  ListPriceItemsRequest,
  ListPriceItemsResponse,
  ListPriceVersionsRequest,
  ListPriceVersionsResponse,
  ListPricingRulesRequest,
  ListPricingRulesResponse,
  PriceItemResponse,
  PriceVersionResponse,
  PricingRuleResponse,
  PricingServiceHandler,
  RejectPriceVersionRequest,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { EstimatePriceUseCase } from '../application/estimate-price.use-case';
import {
  CreatePriceItemUseCase,
  ListPriceItemsUseCase,
} from '../application/price-item.use-cases';
import {
  ApprovePriceVersionUseCase,
  CreatePriceVersionUseCase,
  ListPriceVersionsUseCase,
  RejectPriceVersionUseCase,
} from '../application/price-version.use-cases';
import {
  ActivatePricingRuleUseCase,
  ArchivePricingRuleUseCase,
  CreatePricingRuleUseCase,
  DeletePricingRuleUseCase,
  GetActiveFeeUseCase,
  ListPricingRulesUseCase,
} from '../application/pricing-rule.use-cases';

/** Thin gRPC adapter. Pricing calculations and validation live in the use cases. */
@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class PricingGrpcController implements PricingServiceHandler {
  constructor(
    private readonly estimatePriceUseCase: EstimatePriceUseCase,
    private readonly listPriceItemsUseCase: ListPriceItemsUseCase,
    private readonly createPriceItemUseCase: CreatePriceItemUseCase,
    private readonly listPriceVersionsUseCase: ListPriceVersionsUseCase,
    private readonly createPriceVersionUseCase: CreatePriceVersionUseCase,
    private readonly approvePriceVersionUseCase: ApprovePriceVersionUseCase,
    private readonly rejectPriceVersionUseCase: RejectPriceVersionUseCase,
    private readonly listPricingRulesUseCase: ListPricingRulesUseCase,
    private readonly createPricingRuleUseCase: CreatePricingRuleUseCase,
    private readonly activatePricingRuleUseCase: ActivatePricingRuleUseCase,
    private readonly deletePricingRuleUseCase: DeletePricingRuleUseCase,
    private readonly archivePricingRuleUseCase: ArchivePricingRuleUseCase,
    private readonly getActiveFeeUseCase: GetActiveFeeUseCase,
  ) {}

  @GrpcMethod('PricingService', 'EstimatePrice')
  estimatePrice(request: EstimatePriceRequest): Promise<EstimatePriceResponse> {
    return this.estimatePriceUseCase.execute(request);
  }

  @GrpcMethod('PricingService', 'ListPriceItems')
  listPriceItems(
    request: ListPriceItemsRequest,
  ): Promise<ListPriceItemsResponse> {
    return this.listPriceItemsUseCase.execute(request);
  }

  @GrpcMethod('PricingService', 'CreatePriceItem')
  createPriceItem(request: CreatePriceItemRequest): Promise<PriceItemResponse> {
    return this.createPriceItemUseCase.execute(request);
  }

  @GrpcMethod('PricingService', 'ListPriceVersions')
  listPriceVersions(
    request: ListPriceVersionsRequest,
  ): Promise<ListPriceVersionsResponse> {
    return this.listPriceVersionsUseCase.execute(request);
  }

  @GrpcMethod('PricingService', 'CreatePriceVersion')
  createPriceVersion(
    request: CreatePriceVersionRequest,
  ): Promise<PriceVersionResponse> {
    return this.createPriceVersionUseCase.execute(request);
  }

  @GrpcMethod('PricingService', 'ApprovePriceVersion')
  approvePriceVersion(
    request: ApprovePriceVersionRequest,
  ): Promise<PriceVersionResponse> {
    return this.approvePriceVersionUseCase.execute(request);
  }

  @GrpcMethod('PricingService', 'RejectPriceVersion')
  rejectPriceVersion(
    request: RejectPriceVersionRequest,
  ): Promise<PriceVersionResponse> {
    return this.rejectPriceVersionUseCase.execute(request);
  }

  @GrpcMethod('PricingService', 'ListPricingRules')
  listPricingRules(
    request: ListPricingRulesRequest,
  ): Promise<ListPricingRulesResponse> {
    return this.listPricingRulesUseCase.execute(request);
  }

  @GrpcMethod('PricingService', 'CreatePricingRule')
  createPricingRule(
    request: CreatePricingRuleRequest,
  ): Promise<PricingRuleResponse> {
    return this.createPricingRuleUseCase.execute(request);
  }

  @GrpcMethod('PricingService', 'ActivatePricingRule')
  activatePricingRule(
    request: ActivatePricingRuleRequest,
  ): Promise<PricingRuleResponse> {
    return this.activatePricingRuleUseCase.execute(request);
  }

  @GrpcMethod('PricingService', 'DeletePricingRule')
  deletePricingRule(
    request: DeletePricingRuleRequest,
  ): Promise<DeletePricingRuleResponse> {
    return this.deletePricingRuleUseCase.execute(request);
  }

  @GrpcMethod('PricingService', 'ArchivePricingRule')
  archivePricingRule(
    request: ArchivePricingRuleRequest,
  ): Promise<PricingRuleResponse> {
    return this.archivePricingRuleUseCase.execute(request);
  }

  @GrpcMethod('PricingService', 'GetActiveFee')
  getActiveFee(request: GetActiveFeeRequest): Promise<GetActiveFeeResponse> {
    return this.getActiveFeeUseCase.execute(request);
  }
}
