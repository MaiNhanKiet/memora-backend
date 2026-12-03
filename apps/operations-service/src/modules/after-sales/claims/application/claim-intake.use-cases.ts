import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { isISO8601, isUUID } from 'class-validator';
import {
  CLAIM_STATUSES,
  CLAIM_TRIAGE_STATUSES,
  PHYSICAL_CLAIM_TYPES,
  type AddOwnClaimEvidenceRequest,
  type ClaimEligibilityPreview,
  type ClaimPage,
  type ListClaimTriageQueueRequest,
  type ListOwnClaimsRequest,
  type SubmitOwnClaimRequest,
  type TriageClaimRequest,
} from '@app/contracts';
import {
  ORDER_MILESTONES,
  type OrderMilestones,
} from '../../../shared/order-milestones/order-milestones.port';
import { GetFullOrderHandoverUseCase } from '../../../fulfillment/handover/application/get-full-order-handover.use-case';
import {
  CLAIM_INTAKE_REPOSITORY,
  type ClaimIntakeRepository,
  type ClaimRequester,
  type ClaimSubmission,
} from './claim-intake.repository';

const HCMC_OFFSET = 7 * 60 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
const OFFSET_SUFFIX = /T.*(?:Z|[+-]\d{2}:\d{2})$/;

function requiredText(value: string | undefined, limit: number): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text || text.length > limit)
    throw new BadRequestException('Invalid claim text');
  return text;
}

function optionalText(value: string | undefined, limit: number) {
  return value === undefined ? undefined : requiredText(value, limit);
}

function normalizedId(value: string, version?: '4'): string {
  if (!isUUID(value, version))
    throw new BadRequestException('Invalid claim identifier');
  return value.toLowerCase();
}

function checkedPage({ page, limit }: ClaimPage): ClaimPage {
  if (
    !Number.isInteger(page) ||
    page < 1 ||
    page > 2147483647 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100
  ) {
    throw new BadRequestException('Invalid claim pagination');
  }
  return { page, limit };
}

function eligibilityPreview(
  handedOverAt: string,
  submittedAt: string,
): ClaimEligibilityPreview {
  const handover = Date.parse(handedOverAt);
  const submitted = Date.parse(submittedAt);
  const local = new Date(handover + HCMC_OFFSET);
  const year = local.getUTCFullYear() + 1;
  const month = local.getUTCMonth();
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const warrantyUntil =
    local.setUTCFullYear(year, month, Math.min(local.getUTCDate(), lastDay)) -
    HCMC_OFFSET;
  const directReturnUntil = handover + 7 * DAY;
  return {
    warrantyUntil: new Date(warrantyUntil).toISOString(),
    withinWarrantyWindow: submitted >= handover && submitted <= warrantyUntil,
    directReturnUntil: new Date(directReturnUntil).toISOString(),
    withinDirectReturnWindow:
      submitted >= handover && submitted <= directReturnUntil,
    maintenancePlanCoverage: 'NOT_EVALUATED',
  };
}

@Injectable()
export class ClaimIntakeUseCases {
  constructor(
    @Inject(CLAIM_INTAKE_REPOSITORY)
    private readonly claims: ClaimIntakeRepository,
    @Inject(ORDER_MILESTONES) private readonly orders: OrderMilestones,
    private readonly handover: GetFullOrderHandoverUseCase,
  ) {}

  async submit(request: SubmitOwnClaimRequest, requester: ClaimRequester) {
    const submittedAt = new Date();
    const claim = this.normalizeSubmission(request, submittedAt);
    const fingerprint = createHash('sha256')
      .update(JSON.stringify(claim))
      .digest('hex');
    const replay = await this.claims.findSubmissionReplay(
      claim.requestId,
      requester.customerIdentityId,
      fingerprint,
    );
    if (replay) return replay;
    const order = await this.orders.getContext(claim.orderId);
    if (order.ownerIdentityId !== requester.customerIdentityId) {
      throw new NotFoundException('Order or ring not found');
    }
    if (
      order.status !== 'COMPLETED' ||
      order.fulfillmentMode !== 'PICKUP' ||
      !order.allNone
    ) {
      throw new ConflictException(
        'The order is outside completed All-NONE pickup',
      );
    }
    const items = order.items ?? [];
    const ring = items.find(
      ({ ringItemId }) => ringItemId === claim.ringItemId,
    );
    if (!ring) throw new NotFoundException('Order or ring not found');
    const proof = await this.handover.executePickupProofForOrder(claim.orderId);
    if (
      !proof ||
      proof.completedAt > submittedAt ||
      proof.finalConfirmationId !== order.finalConfirmationId ||
      proof.items.length !== items.length ||
      !items.every((item) =>
        proof.items.some(
          (handed) =>
            handed.ringItemId === item.ringItemId &&
            handed.ringItemVersionId === item.ringItemVersionId,
        ),
      )
    ) {
      throw new ConflictException(
        'A completed handover of the full order is required',
      );
    }
    return this.claims.submit(
      claim,
      requester,
      fingerprint,
      {
        source: 'SALE_PICKUP',
        handoverId: proof.handoverId,
        handedOverAt: proof.completedAt.toISOString(),
        finalConfirmationId: proof.finalConfirmationId,
        ringItemVersionId: ring.ringItemVersionId,
      },
      submittedAt,
    );
  }

  listOwn(request: ListOwnClaimsRequest, customerIdentityId: string) {
    if (
      request.status !== undefined &&
      !CLAIM_STATUSES.includes(request.status)
    ) {
      throw new BadRequestException('Invalid claim status');
    }
    return this.claims.listOwn(customerIdentityId, {
      ...checkedPage(request),
      status: request.status,
    });
  }

  getOwn(claimId: string, customerIdentityId: string) {
    return this.claims.getOwn(normalizedId(claimId), customerIdentityId);
  }

  addEvidence(request: AddOwnClaimEvidenceRequest, requester: ClaimRequester) {
    return this.claims.appendEvidence(
      normalizedId(request.claimId),
      normalizedId(request.requestId, '4'),
      requiredText(request.evidenceNote, 1000),
      requester,
    );
  }

  listQueue(request: ListClaimTriageQueueRequest) {
    if (
      (request.status !== undefined &&
        !CLAIM_TRIAGE_STATUSES.includes(request.status)) ||
      (request.claimType !== undefined &&
        !PHYSICAL_CLAIM_TYPES.includes(request.claimType))
    ) {
      throw new BadRequestException('Invalid triage filters');
    }
    return this.claims.listQueue({
      ...checkedPage(request),
      status: request.status,
      claimType: request.claimType,
    });
  }

  async triage(request: TriageClaimRequest, managerId: string) {
    if (!PHYSICAL_CLAIM_TYPES.includes(request.proposedClaimType)) {
      throw new BadRequestException('Invalid initial claim classification');
    }
    const decision = {
      claimId: normalizedId(request.claimId),
      managerId,
      proposedClaimType: request.proposedClaimType,
      reason: requiredText(request.reason, 1000),
    };
    const replay = await this.claims.findTriageReplay(decision);
    if (replay) return replay;
    const context = await this.claims.getTriageContext(decision.claimId);
    const proof = await this.handover.executePickupProofForOrder(
      context.orderId,
    );
    if (
      !proof ||
      proof.handoverId !== context.origin.handoverId ||
      proof.finalConfirmationId !== context.origin.finalConfirmationId ||
      proof.completedAt.toISOString() !== context.origin.handedOverAt ||
      !proof.items.some(
        (item) =>
          item.ringItemId === context.ringItemId &&
          item.ringItemVersionId === context.origin.ringItemVersionId,
      )
    ) {
      throw new ConflictException(
        'The original handover does not match the claim',
      );
    }
    return this.claims.triage(
      decision,
      context,
      eligibilityPreview(context.origin.handedOverAt, context.submittedAt),
    );
  }

  private normalizeSubmission(
    request: SubmitOwnClaimRequest,
    submittedAt: Date,
  ): ClaimSubmission {
    if (!PHYSICAL_CLAIM_TYPES.includes(request.claimType)) {
      throw new BadRequestException('Invalid physical claim type');
    }
    let discoveredAt: string | undefined;
    if (request.discoveredAt !== undefined) {
      const value = request.discoveredAt;
      const timestamp = Date.parse(value);
      if (
        !OFFSET_SUFFIX.test(value) ||
        !isISO8601(value, { strict: true, strictSeparator: true }) ||
        !Number.isFinite(timestamp) ||
        timestamp > submittedAt.getTime()
      ) {
        throw new BadRequestException('Invalid issue discovery date');
      }
      discoveredAt = new Date(timestamp).toISOString();
    }
    return {
      requestId: normalizedId(request.requestId, '4'),
      orderId: normalizedId(request.orderId),
      ringItemId: normalizedId(request.ringItemId),
      claimType: request.claimType,
      issueCategory: requiredText(request.issueCategory, 80),
      description: requiredText(request.description, 2000),
      discoveredAt,
      requestedResolution: optionalText(request.requestedResolution, 80),
      evidenceNote: optionalText(request.evidenceNote, 1000),
    };
  }
}
