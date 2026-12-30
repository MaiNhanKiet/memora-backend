import {
  BadRequestException,
  Controller,
  Inject,
  UseGuards,
} from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { isUUID } from 'class-validator';
import {
  MEMORY_RING_SERVICE_NAME,
  type OwnRingsRequest,
  type OwnRingsResponse,
  type RingMatch,
  type RingMatchRequest,
  type RingSignature,
  type RingSignatureRequest,
  type UsedFilesRequest,
  type UsedFilesResponse,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { requireSignedInCustomer } from '../../../shared/signed-in-customer';
import { MatchRingUseCase } from '../application/match-ring.use-case';
import {
  MEMORY_RING_READER,
  type MemoryRingReader,
} from '../application/memory-ring.reader';

/** Only experience-service calls it. */
@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class MemoryRingGrpcController {
  constructor(
    @Inject(MEMORY_RING_READER) private readonly rings: MemoryRingReader,
    private readonly match: MatchRingUseCase,
  ) {}

  @GrpcMethod(MEMORY_RING_SERVICE_NAME, 'ListOwnRings')
  async listOwnRings({
    actor,
    ringItemIds,
  }: OwnRingsRequest): Promise<OwnRingsResponse> {
    const { customerId } = requireSignedInCustomer(actor);
    // An empty list is not on the wire: it means all of them.
    const ids = ringItemIds?.length ? idsOf(ringItemIds) : undefined;
    return { items: await this.rings.own(customerId, ids) };
  }

  @GrpcMethod(MEMORY_RING_SERVICE_NAME, 'MatchRing')
  matchRing(request: RingMatchRequest): Promise<RingMatch> {
    return this.match.run(request);
  }

  @GrpcMethod(MEMORY_RING_SERVICE_NAME, 'ListUsedFiles')
  async listUsedFiles({
    assetIds = [],
  }: UsedFilesRequest): Promise<UsedFilesResponse> {
    return { assetIds: await this.rings.usedFiles(idsOf(assetIds)) };
  }

  @GrpcMethod(MEMORY_RING_SERVICE_NAME, 'GetRingSignature')
  getRingSignature({
    ringItemId,
  }: RingSignatureRequest): Promise<RingSignature> {
    const [id] = idsOf([ringItemId]);
    return this.rings.signature(id);
  }
}

function idsOf(ids: readonly string[]): readonly string[] {
  if (ids.every((id) => isUUID(id))) return ids;
  throw new BadRequestException('An id is not a UUID');
}
