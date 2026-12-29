import { Inject, Injectable } from '@nestjs/common';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  CLAIM_LIMITS,
  CLAIM_REASONS,
  CLAIM_WISHES,
  type ClaimStaffDetail,
  type CounterClaimCreateRequest,
} from '@app/contracts';
import { CounterPeople } from '../../../shared/iam-grpc/counter-people';
import { Refusal } from '../../../shared/refusal';
import {
  readPictureIds,
  readText,
  requireCondition,
  requireOneOf,
  requireText,
} from '../../claims-shared/application/claim-input';
import { ClaimNotices } from '../../claims-shared/application/claim-notices';
import { ClaimPictures } from '../../claims-shared/application/claim-pictures';
import { answerClaim } from '../../claims-shared/application/claim-refusals';
import { ClaimSettings } from '../../claims-shared/application/claim-settings';
import {
  CLAIM_RINGS,
  CLAIM_STORE,
  type ClaimRings,
  type ClaimStore,
} from '../../claims-shared/application/claim-store.port';
import { ClaimViews } from '../../claims-shared/application/claim-views';
import {
  requireClaimable,
  requireSerial,
} from '../../claims-shared/domain/ring-refusal';
import { dueAfter } from '../../claims-shared/domain/working-days';
import { readSerial } from './staff-claims.queries';

/** A claim for the person at the counter: an account, a guest, or somebody who was given the ring. */
@Injectable()
export class CounterClaimUseCase {
  constructor(
    @Inject(CLAIM_STORE) private readonly claims: ClaimStore,
    @Inject(CLAIM_RINGS) private readonly rings: ClaimRings,
    private readonly people: CounterPeople,
    private readonly settings: ClaimSettings,
    private readonly pictures: ClaimPictures,
    private readonly views: ClaimViews,
    private readonly notices: ClaimNotices,
  ) {}

  /** The code of the person is used up last: whatever else is wrong is said before. */
  create(
    request: CounterClaimCreateRequest,
    clock = () => new Date(),
  ): Promise<ClaimStaffDetail> {
    return answerClaim(async () => {
      const { userId: staffUserId } = requireUserActor(
        parseVerifiedActor(request.actor),
      );
      const serialNo = readSerial(request.serialNo);
      const requestedType = requireOneOf(
        'requestedType',
        request.requestedType,
        CLAIM_WISHES,
      );
      const description = requireText(
        'description',
        request.description,
        CLAIM_LIMITS.TEXT_LENGTH,
      );
      const relation = readText(
        'relation',
        request.relation,
        CLAIM_LIMITS.RELATION_LENGTH,
      );
      const received = request.received && {
        condition: requireCondition(request.received, 'received.'),
      };
      const pictureIds = readPictureIds(request.evidenceAssetIds);

      const ring = await this.rings.bySerial(serialNo);
      if (!ring) throw new Refusal(CLAIM_REASONS.RING_NOT_FOUND);
      requireSerial(ring.ring, serialNo);
      requireClaimable(ring);
      await this.pictures.require(pictureIds, staffUserId);
      const { decision, inspection, holidays } = await this.settings.days();

      const { challengeId, code, fullName, phone } = request.requester;
      const { owner } = ring.ring;
      const requesterId = await this.people.confirm({
        staffUserId,
        challengeId,
        code,
        fullName,
        phone,
        buyerUserId: owner.userId,
      });
      const isOwner = requesterId === owner.userId;
      if (!isOwner && !relation) {
        throw new Refusal(CLAIM_REASONS.RELATION_REQUIRED);
      }
      const now = clock();
      const claim = await this.claims.create({
        ring,
        requesterId,
        requestedType,
        description,
        relation: isOwner ? undefined : relation,
        pictureIds,
        received,
        dueAt: dueAfter(now, received ? inspection : decision, holidays),
        actorUserId: staffUserId,
        now,
      });
      this.notices.received(claim);
      return this.views.forStaff(claim, now);
    });
  }
}
