import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  PreconditionFailedException,
} from '@nestjs/common';
import type {
  CreateRingItemVersionFromCurrentRequest,
  RingItemVersionStatusResponse,
} from '@app/contracts';
import { CloseSupersededOrderPaymentsUseCase } from './close-superseded-order-payments.use-case';
import {
  RING_ITEM_VERSION_REPOSITORY,
  type RingItemVersionRepository,
} from './ring-item-version.repository';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_REASON_LENGTH = 2000;

/**
 * Internal (Operations placement after REQUEST_CHANGES, V1/V2 2026-12-09): version N+1 as a DRAFT
 * revision. The base is not superseded here; submitting the new version supersedes it.
 */
@Injectable()
export class CreateRingItemVersionFromCurrentUseCase {
  constructor(
    @Inject(RING_ITEM_VERSION_REPOSITORY)
    private readonly repository: RingItemVersionRepository,
    private readonly closeSupersededPayments: CloseSupersededOrderPaymentsUseCase,
  ) {}

  async execute(
    request: CreateRingItemVersionFromCurrentRequest,
  ): Promise<RingItemVersionStatusResponse> {
    const ringItemId = requireUuid(request.ringItemId, 'ringItemId');
    const baseVersionId = requireUuid(request.baseVersionId, 'baseVersionId');
    const changeReason = (request.changeReason ?? '').trim();
    if (changeReason === '' || changeReason.length > MAX_REASON_LENGTH) {
      throw new BadRequestException('changeReason must be 1..2000 characters');
    }
    const createdByUserId =
      request.createdByUserId === undefined || request.createdByUserId === ''
        ? undefined
        : requireUuid(request.createdByUserId, 'createdByUserId');

    const outcome = await this.repository.createFromCurrent({
      ringItemId,
      baseVersionId,
      changeReason,
      ...(createdByUserId === undefined ? {} : { createdByUserId }),
      ...(request.revisionKind ? { revisionKind: request.revisionKind } : {}),
    });
    switch (outcome.kind) {
      case 'NOT_FOUND':
        throw new NotFoundException('RING_ITEM_VERSION_NOT_FOUND');
      case 'NOT_CURRENT':
        throw new PreconditionFailedException('VERSION_NOT_CURRENT');
      case 'QUOTA_USED':
        throw new PreconditionFailedException('DESIGN_EDIT_QUOTA_USED');
      case 'NOT_ALLOWED':
      case 'IN_REVIEW':
      case 'DRAFT_OPEN':
        throw new PreconditionFailedException('INVALID_TRANSITION');
      default:
        this.closeSupersededPayments.afterQuoteChange(outcome.orderId);
        return {
          ringItemId: outcome.ringItemId,
          ringItemVersionId: outcome.versionId,
          versionNo: outcome.versionNo,
          status: outcome.status,
          previousStatus: outcome.previousStatus,
          changed: outcome.kind === 'CREATED',
          parentVersionId: outcome.parentVersionId,
        };
    }
  }
}

function requireUuid(value: string | undefined, field: string): string {
  const v = (value ?? '').trim();
  if (!UUID.test(v)) {
    throw new BadRequestException(`${field} must be a UUID`);
  }
  return v;
}
