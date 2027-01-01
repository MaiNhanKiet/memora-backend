import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  CLAIM_STAFF_SERVICE_NAME,
  type ClaimAnswerRequest,
  type ClaimEscalateRequest,
  type ClaimEventListResponse,
  type ClaimHandBackRequest,
  type ClaimIntakeRequest,
  type ClaimListItem,
  type ClaimPaymentRequest,
  type ClaimPickupCodeCheckRequest,
  type ClaimProposeRequest,
  type ClaimRequest,
  type ClaimRingLookup,
  type ClaimRingLookupRequest,
  type ClaimStaffDetail,
  type ClaimStaffListRequest,
  type ClaimStaffServiceHandler,
  type ClaimStageCounts,
  type ClaimStopRepairRequest,
  type ClaimTriageRequest,
  type CounterClaimCreateRequest,
  type DepositPayment,
  type PaginatedGrpcResult,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { ClaimPaymentsUseCases } from '../../claims-handover/application/claim-payments.use-cases';
import { PickupCodeUseCases } from '../../claims-handover/application/pickup-code.use-cases';
import { StopRepairUseCase } from '../../claims-repairs/application/stop-repair.use-case';
import { ClaimDecisionsUseCases } from '../application/claim-decisions.use-cases';
import { CounterClaimUseCase } from '../application/counter-claim.use-case';
import { StaffClaimsQueries } from '../application/staff-claims.queries';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class ClaimStaffGrpcController implements ClaimStaffServiceHandler {
  constructor(
    private readonly queries: StaffClaimsQueries,
    private readonly counter: CounterClaimUseCase,
    private readonly decisions: ClaimDecisionsUseCases,
    private readonly repairs: StopRepairUseCase,
    private readonly payments: ClaimPaymentsUseCases,
    private readonly codes: PickupCodeUseCases,
  ) {}

  @GrpcMethod(CLAIM_STAFF_SERVICE_NAME, 'LookUpRing')
  lookUpRing(request: ClaimRingLookupRequest): Promise<ClaimRingLookup> {
    return this.queries.lookUpRing(request);
  }

  @GrpcMethod(CLAIM_STAFF_SERVICE_NAME, 'CreateCounterClaim')
  createCounterClaim(
    request: CounterClaimCreateRequest,
  ): Promise<ClaimStaffDetail> {
    return this.counter.create(request);
  }

  @GrpcMethod(CLAIM_STAFF_SERVICE_NAME, 'ListClaims')
  listClaims(
    request: ClaimStaffListRequest,
  ): Promise<PaginatedGrpcResult<ClaimListItem>> {
    return this.queries.list(request);
  }

  @GrpcMethod(CLAIM_STAFF_SERVICE_NAME, 'CountClaims')
  countClaims(): Promise<ClaimStageCounts> {
    return this.queries.count();
  }

  @GrpcMethod(CLAIM_STAFF_SERVICE_NAME, 'GetClaim')
  getClaim(request: ClaimRequest): Promise<ClaimStaffDetail> {
    return this.queries.get(request);
  }

  @GrpcMethod(CLAIM_STAFF_SERVICE_NAME, 'ListClaimEvents')
  listClaimEvents(request: ClaimRequest): Promise<ClaimEventListResponse> {
    return this.queries.events(request);
  }

  @GrpcMethod(CLAIM_STAFF_SERVICE_NAME, 'TriageClaim')
  triageClaim(request: ClaimTriageRequest): Promise<ClaimStaffDetail> {
    return this.decisions.triage(request);
  }

  @GrpcMethod(CLAIM_STAFF_SERVICE_NAME, 'TakeRing')
  takeRing(request: ClaimIntakeRequest): Promise<ClaimStaffDetail> {
    return this.decisions.takeRing(request);
  }

  @GrpcMethod(CLAIM_STAFF_SERVICE_NAME, 'ProposeResolution')
  proposeResolution(request: ClaimProposeRequest): Promise<ClaimStaffDetail> {
    return this.decisions.propose(request);
  }

  @GrpcMethod(CLAIM_STAFF_SERVICE_NAME, 'RecordAnswer')
  recordAnswer(request: ClaimAnswerRequest): Promise<ClaimStaffDetail> {
    return this.decisions.recordAnswer(request);
  }

  @GrpcMethod(CLAIM_STAFF_SERVICE_NAME, 'ConfirmPlan')
  confirmPlan(request: ClaimRequest): Promise<ClaimStaffDetail> {
    return this.decisions.confirmPlan(request);
  }

  @GrpcMethod(CLAIM_STAFF_SERVICE_NAME, 'EscalateClaim')
  escalateClaim(request: ClaimEscalateRequest): Promise<ClaimStaffDetail> {
    return this.decisions.escalate(request);
  }

  @GrpcMethod(CLAIM_STAFF_SERVICE_NAME, 'HandBack')
  handBack(request: ClaimHandBackRequest): Promise<ClaimStaffDetail> {
    return this.decisions.handBack(request);
  }

  @GrpcMethod(CLAIM_STAFF_SERVICE_NAME, 'StopRepair')
  stopRepair(request: ClaimStopRepairRequest): Promise<ClaimStaffDetail> {
    return this.repairs.stop(request);
  }

  @GrpcMethod(CLAIM_STAFF_SERVICE_NAME, 'OpenCounterPayment')
  openCounterPayment(request: ClaimPaymentRequest): Promise<DepositPayment> {
    return this.payments.openAtCounter(request);
  }

  @GrpcMethod(CLAIM_STAFF_SERVICE_NAME, 'CheckPickupCode')
  checkPickupCode(
    request: ClaimPickupCodeCheckRequest,
  ): Promise<ClaimStaffDetail> {
    return this.codes.check(request);
  }
}
