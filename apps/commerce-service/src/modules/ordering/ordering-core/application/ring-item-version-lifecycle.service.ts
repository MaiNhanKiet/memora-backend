import {
  BadRequestException,
  Injectable,
  NotFoundException,
  PreconditionFailedException,
} from '@nestjs/common';
import type {
  CreateRingItemVersionFromCurrentRequest,
  RingItemVersionStatusResponse,
  TransitionRingItemVersionStatusRequest,
} from '@app/contracts';
import { RingItemVersionRepository } from '../infrastructure/ring-item-version.repository';
import {
  canStartChange,
  decideTransition,
  isRingItemVersionStatus,
  type RingItemVersionStatus,
} from './ring-item-version-lifecycle';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_REASON_LENGTH = 2000;

/**
 * D-P-20: Ring Item Version lifecycle for Operations personalization (internal callers only,
 * guarded by the Commerce internal secret). The caller owns the business check (customer,
 * Manager, change request); Commerce enforces "current version" and the transition table.
 * Stable codes are carried in the error message.
 */
@Injectable()
export class RingItemVersionLifecycleService {
  constructor(private readonly repository: RingItemVersionRepository) {}

  async transition(
    request: TransitionRingItemVersionStatusRequest,
  ): Promise<RingItemVersionStatusResponse> {
    const id = requireUuid(request.ringItemVersionId, 'ringItemVersionId');
    const to = requireStatus(request.toStatus, 'toStatus');
    const expectedFrom =
      request.expectedFromStatus === undefined ||
      request.expectedFromStatus === ''
        ? undefined
        : requireStatus(request.expectedFromStatus, 'expectedFromStatus');

    // Two attempts: a concurrent writer can move the version between the read and the update.
    for (let attempt = 0; attempt < 2; attempt++) {
      const version = await this.repository.findVersion(id);
      if (!version) {
        throw new NotFoundException('RING_ITEM_VERSION_NOT_FOUND');
      }
      if (version.currentVersionId !== version.id) {
        throw new PreconditionFailedException('VERSION_NOT_CURRENT');
      }
      if (!isRingItemVersionStatus(version.status)) {
        throw new PreconditionFailedException('INVALID_TRANSITION');
      }
      const decision = decideTransition({
        current: version.status,
        to,
        ...(expectedFrom === undefined ? {} : { expectedFrom }),
      });
      if (decision.kind === 'REJECT') {
        throw new PreconditionFailedException(decision.reason);
      }
      if (decision.kind === 'ALREADY') {
        return toResponse(version, version.status, version.status, false);
      }
      if ((await this.repository.setStatusIf(id, version.status, to)) === 1) {
        return toResponse(version, to, version.status, true);
      }
    }
    throw new PreconditionFailedException('STATUS_MISMATCH');
  }

  async createFromCurrent(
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
      isValidBase: (status) =>
        isRingItemVersionStatus(status) && canStartChange(status),
    });
    switch (outcome.kind) {
      case 'NOT_FOUND':
        throw new NotFoundException('RING_ITEM_VERSION_NOT_FOUND');
      case 'NOT_CURRENT':
        throw new PreconditionFailedException('VERSION_NOT_CURRENT');
      case 'INVALID_BASE':
        throw new PreconditionFailedException('INVALID_TRANSITION');
      default:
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

function requireStatus(
  value: string | undefined,
  field: string,
): RingItemVersionStatus {
  const v = (value ?? '').trim().toUpperCase();
  if (!isRingItemVersionStatus(v)) {
    throw new BadRequestException(`${field} is not a Ring Item Version status`);
  }
  return v;
}

function toResponse(
  version: {
    id: string;
    ringItemId: string;
    versionNo: number;
    parentVersionId: string | null;
  },
  status: string,
  previousStatus: string,
  changed: boolean,
): RingItemVersionStatusResponse {
  return {
    ringItemId: version.ringItemId,
    ringItemVersionId: version.id,
    versionNo: version.versionNo,
    status,
    previousStatus,
    changed,
    parentVersionId: version.parentVersionId ?? '',
  };
}
