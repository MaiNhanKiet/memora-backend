import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  isValidPagination,
  parseVerifiedActor,
  requireCustomerIdentity,
  requireUserActor,
} from '@app/common';
import {
  DATA_RIGHTS_DECISIONS,
  DATA_RIGHTS_STATUSES,
  DATA_RIGHTS_TYPES,
  type DecideDataRightsRequest,
  type GetDataRightsRequest,
  type ListDataRightsRequestsRequest,
  type SubmitDataRightsRequest,
} from '@app/contracts';
import {
  DATA_RIGHTS_REPOSITORY,
  type DataRightsRepository,
} from './data-rights.repository';

function caseIdentifier(value: string): string {
  if (!isUUID(value))
    throw new BadRequestException('Invalid data rights identifier');
  return value.toLowerCase();
}

@Injectable()
export class DataRightsUseCases {
  constructor(
    @Inject(DATA_RIGHTS_REPOSITORY)
    private readonly repository: DataRightsRepository,
  ) {}

  submit(request: SubmitDataRightsRequest) {
    const actor = parseVerifiedActor(request.actor);
    const customerIdentityId = requireCustomerIdentity(actor);
    if (!DATA_RIGHTS_TYPES.includes(request.requestType))
      throw new BadRequestException('Invalid data rights request type');
    return this.repository.submit({
      requestId: caseIdentifier(request.requestId),
      requestType: request.requestType,
      customerIdentityId,
      userId: actor.kind === 'USER' ? actor.userId : undefined,
    });
  }

  list(request: ListDataRightsRequestsRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    const { page, limit, status } = request;
    if (
      !isValidPagination(page, limit) ||
      page > 2147483647 ||
      (status !== undefined && !DATA_RIGHTS_STATUSES.includes(status))
    )
      throw new BadRequestException('Invalid data rights queue filters');
    return this.repository.list(page, limit, status);
  }

  get(request: GetDataRightsRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.repository.get(caseIdentifier(request.caseId));
  }

  decide(request: DecideDataRightsRequest) {
    const { userId } = requireUserActor(parseVerifiedActor(request.actor));
    const { expectedRevision, decision } = request;
    const reason = request.reason?.trim();
    if (
      expectedRevision === undefined ||
      !Number.isInteger(expectedRevision) ||
      expectedRevision < 0 ||
      expectedRevision >= 2147483647 ||
      !DATA_RIGHTS_DECISIONS.includes(decision) ||
      !reason ||
      reason.length > 1000
    )
      throw new BadRequestException(
        'A valid decision, reason and case revision are required',
      );
    return this.repository.decide({
      caseId: caseIdentifier(request.caseId),
      decision,
      reason,
      expectedRevision,
      adminId: userId,
    });
  }
}
