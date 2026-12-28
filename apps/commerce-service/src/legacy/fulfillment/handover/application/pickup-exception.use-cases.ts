import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { createHash } from 'node:crypto';
import {
  PICKUP_EXCEPTION_LIST_FILTERS,
  PICKUP_RING_ISSUES,
  type GetPickupExceptionRequest,
  type ListPickupExceptionsRequest,
  type ListPickupExceptionsResponse,
  type PickupException,
  type ReportPickupExceptionRequest,
} from '@app/contracts';
import {
  ORDER_MILESTONES,
  type OrderMilestones,
} from '../../../shared/order-milestones/order-milestones.port';
import { isEvidencePhoto } from '../../shared/evidence-photo/evidence-photo';
import {
  PICKUP_EXCEPTION_REPOSITORY,
  type PickupEvidencePhoto,
  type PickupExceptionRepository,
  type ReportPickupException,
  type StoredPickupException,
} from './pickup-exception.repository';

/**
 * MF03-PICKUP01 / MF03-AF15: a ring of a Store pickup order is found missing or
 * damaged at the counter before Complete Handover. The report cancels the open
 * pickup session and QR and opens the same handover recovery as a dispatch
 * ring exception; Final QC then decides PROCEED or REWORK and the order goes
 * back to READY_FOR_HANDOVER through BeginHandoverRecovery / MarkReady.
 */
@Injectable()
export class PickupExceptionUseCases {
  constructor(
    @Inject(PICKUP_EXCEPTION_REPOSITORY)
    private readonly repository: PickupExceptionRepository,
    @Inject(ORDER_MILESTONES) private readonly orders: OrderMilestones,
  ) {}

  async report(
    request: ReportPickupExceptionRequest,
    actorId: string,
  ): Promise<PickupException> {
    const input = this.validate(request, actorId);
    const prior = await this.repository.findByRequest(
      input.orderId,
      input.requestId,
    );
    if (prior) return this.replay(prior, input);
    const order = await this.orders.getContext(input.orderId);
    if (order.fulfillmentMode !== 'PICKUP')
      throw new ConflictException('PICKUP_ORDER_REQUIRED');
    if (order.status !== 'READY_FOR_HANDOVER')
      throw new ConflictException('ORDER_NOT_READY_FOR_HANDOVER');
    if (order.pickupBlocked)
      throw new ConflictException('ORDER_PICKUP_BLOCKED');
    const ringIds = new Set(order.items?.map(({ ringItemId }) => ringItemId));
    if (input.ringItemIds.some((id) => !ringIds.has(id)))
      throw new ConflictException('RING_NOT_IN_ORDER');
    const { saved, created } = await this.repository.report(input);
    return created ? this.toResponse(saved) : this.replay(saved, input);
  }

  async get(request: GetPickupExceptionRequest): Promise<PickupException> {
    if (!isUUID(request.orderId) || !isUUID(request.exceptionId))
      throw new BadRequestException('Pickup exception ids must be UUIDs');
    const saved = await this.repository.get(
      request.orderId.toLowerCase(),
      request.exceptionId.toLowerCase(),
    );
    if (!saved) throw new NotFoundException('PICKUP_EXCEPTION_NOT_FOUND');
    return this.withEvidenceUrl(saved);
  }

  /**
   * 07: every pickup exception of the order (status ALL) or only those whose handover recovery is
   * still open (OPEN, the default), newest first, each with its ring items, evidence photo and
   * recovery status. An unknown order is 404 (Commerce order context).
   */
  async list(
    request: ListPickupExceptionsRequest,
  ): Promise<ListPickupExceptionsResponse> {
    const status = request.status || 'OPEN';
    if (
      !isUUID(request.orderId) ||
      !PICKUP_EXCEPTION_LIST_FILTERS.includes(status)
    )
      throw new BadRequestException('INVALID_PICKUP_EXCEPTION_FILTER');
    const order = await this.orders.getContext(request.orderId.toLowerCase());
    const saved = await this.repository.list(order.orderId, status === 'OPEN');
    return {
      items: await Promise.all(
        saved.map((exception) => this.withEvidenceUrl(exception)),
      ),
    };
  }

  private async withEvidenceUrl(
    saved: StoredPickupException,
  ): Promise<PickupException> {
    const evidenceUrl =
      saved.evidenceKey && saved.evidenceContentType
        ? await this.repository.signEvidence(
            saved.evidenceKey,
            saved.evidenceContentType,
          )
        : undefined;
    return { ...this.toResponse(saved), evidenceUrl };
  }

  private validate(
    request: ReportPickupExceptionRequest,
    actorId: string,
  ): ReportPickupException {
    const note = request.note?.trim();
    const ringItemIds = (request.ringItemIds ?? [])
      .map((id) => id.toLowerCase())
      .sort();
    if (
      !isUUID(request.orderId) ||
      !isUUID(request.requestId) ||
      !PICKUP_RING_ISSUES.includes(request.issueCode) ||
      !ringItemIds.length ||
      ringItemIds.length > 2 ||
      new Set(ringItemIds).size !== ringItemIds.length ||
      ringItemIds.some((id) => !isUUID(id)) ||
      !note ||
      note.length > 1000
    )
      throw new BadRequestException('INVALID_PICKUP_EXCEPTION');
    return {
      orderId: request.orderId.toLowerCase(),
      requestId: request.requestId.toLowerCase(),
      issueCode: request.issueCode,
      ringItemIds,
      note,
      evidence: this.readEvidence(request),
      actorId,
    };
  }

  private readEvidence(
    request: ReportPickupExceptionRequest,
  ): PickupEvidencePhoto | undefined {
    if (!request.evidenceBytes?.length) {
      if (request.evidenceContentType)
        throw new BadRequestException('INVALID_EVIDENCE_PHOTO');
      return undefined;
    }
    const bytes = Buffer.from(request.evidenceBytes);
    const contentType = request.evidenceContentType;
    if (!isEvidencePhoto(bytes, contentType))
      throw new BadRequestException('INVALID_EVIDENCE_PHOTO');
    return {
      bytes,
      contentType,
      checksum: createHash('sha256').update(bytes).digest('hex'),
    };
  }

  /** A retry with the same requestId returns the stored report; other data is 409. */
  private replay(
    saved: StoredPickupException,
    input: ReportPickupException,
  ): PickupException {
    if (
      saved.issueCode !== input.issueCode ||
      saved.note !== input.note ||
      saved.ringItemIds.join(',') !== input.ringItemIds.join(',') ||
      (saved.evidenceChecksum ?? null) !== (input.evidence?.checksum ?? null)
    )
      throw new ConflictException('REQUEST_ID_IN_USE');
    return this.toResponse(saved);
  }

  private toResponse(saved: StoredPickupException): PickupException {
    return {
      exceptionId: saved.id,
      orderId: saved.orderId,
      issueCode: saved.issueCode,
      ringItemIds: saved.ringItemIds,
      note: saved.note,
      status: saved.recoveryOpen ? 'RECOVERY_IN_PROGRESS' : 'RECOVERED',
      recoveryId: saved.recoveryId,
      productionExceptionIds: saved.productionExceptionIds,
      revokedSessionIds: saved.revokedSessionIds,
      reportedByUserId: saved.reportedByUserId,
      reportedAt: saved.reportedAt.toISOString(),
      hasEvidence: Boolean(saved.evidenceKey),
    };
  }
}
