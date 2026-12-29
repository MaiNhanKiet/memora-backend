import { Inject, Injectable } from '@nestjs/common';
import {
  CLAIM_LIMITS,
  CLAIM_REASONS,
  CLAIM_WISHES,
  type ClaimAnswerRequest,
  type ClaimCancelRequest,
  type ClaimCreateRequest,
  type ClaimDetail,
  type ClaimEvidenceRequest,
} from '@app/contracts';
import { dueAfter } from '../../../shared/claims/working-days';
import { Refusal } from '../../../shared/refusal';
import { StartRepairsUseCase } from '../../claims-repairs/application/start-repairs.use-case';
import {
  readAmount,
  readPictureIds,
  readText,
  refused,
  requireId,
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
  requireAccount,
  requireClaimant,
} from '../../claims-shared/application/claimant';
import {
  answerProposal,
  cancel,
  sendInfo,
} from '../../claims-shared/domain/claim-decisions';
import { requireClaimable } from '../../claims-shared/domain/ring-refusal';

/** What a requester does with their own claims. */
@Injectable()
export class OwnClaimsUseCases {
  constructor(
    @Inject(CLAIM_STORE) private readonly claims: ClaimStore,
    @Inject(CLAIM_RINGS) private readonly rings: ClaimRings,
    private readonly settings: ClaimSettings,
    private readonly pictures: ClaimPictures,
    private readonly views: ClaimViews,
    private readonly notices: ClaimNotices,
    private readonly repairs: StartRepairsUseCase,
  ) {}

  create(
    request: ClaimCreateRequest,
    clock = () => new Date(),
  ): Promise<ClaimDetail> {
    return answerClaim(async () => {
      const { userId } = requireAccount(request.actor);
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
      const pictureIds = readPictureIds(request.evidenceAssetIds);
      const ring = await this.rings.ownedBy(
        requireId(request.ringItemId, CLAIM_REASONS.RING_NOT_FOUND),
        userId,
      );
      if (!ring) throw new Refusal(CLAIM_REASONS.RING_NOT_FOUND);
      requireClaimable(ring);
      await this.pictures.require(pictureIds, userId);
      const { decision, holidays } = await this.settings.days();
      const now = clock();
      const claim = await this.claims.create({
        ring,
        requesterId: userId,
        requestedType,
        description,
        pictureIds,
        dueAt: dueAfter(now, decision, holidays),
        actorUserId: userId,
        now,
      });
      this.notices.received(claim);
      this.notices.toStore(claim, 'NEW');
      return this.views.forClaimant(claim, now);
    });
  }

  /** The answer to what the store asked. */
  sendInfo(
    request: ClaimEvidenceRequest,
    clock = () => new Date(),
  ): Promise<ClaimDetail> {
    return answerClaim(async () => {
      const { userId, isGuest } = requireClaimant(request.actor);
      const claimId = requireId(request.claimId);
      const text = readText('text', request.text, CLAIM_LIMITS.TEXT_LENGTH);
      const pictureIds = readPictureIds(request.evidenceAssetIds);
      if (isGuest && pictureIds.length > 0) {
        throw refused(
          'evidenceAssetIds',
          'cần đăng nhập để gửi ảnh, hoặc nhờ nhân viên tại cửa hàng chụp giúp',
        );
      }
      if (!text && pictureIds.length === 0) {
        throw refused('text', 'cần có nội dung hoặc ảnh');
      }
      await this.pictures.require(pictureIds, userId);
      const days = await this.settings.days();
      const { claim, isNew } = await this.claims.change(
        {
          claimId,
          requesterId: userId,
          actorUserId: userId,
          request: ['SEND_INFO', text, pictureIds],
          clock,
        },
        (found, { now }) => sendInfo(found, { text, pictureIds }, days, now),
      );
      if (isNew) this.notices.toStore(claim, 'ANSWERED');
      return this.views.forClaimant(claim, clock());
    });
  }

  answer(
    request: ClaimAnswerRequest,
    clock = () => new Date(),
  ): Promise<ClaimDetail> {
    return answerClaim(async () => {
      const { userId } = requireClaimant(request.actor);
      const claimId = requireId(request.claimId);
      const note = readText('reason', request.note);
      const accepted = request.accepted === true;
      const expectedAmountVnd = readAmount(
        'expectedAmountVnd',
        request.expectedAmountVnd,
      );
      if (accepted && expectedAmountVnd === undefined) {
        throw refused('expectedAmountVnd', 'cần có khi đồng ý');
      }
      const days = await this.settings.days();
      const { claim, isNew } = await this.claims.change(
        {
          claimId,
          requesterId: userId,
          actorUserId: userId,
          request: ['ANSWER', accepted, String(expectedAmountVnd), note],
          clock,
        },
        (found, { now }) =>
          answerProposal(
            found,
            accepted && expectedAmountVnd !== undefined
              ? { accepted, expectedAmountVnd, note, at: 'ONLINE' }
              : { accepted: false, days, note, at: 'ONLINE' },
            now,
          ),
      );
      if (isNew) this.notices.toStore(claim, accepted ? 'AGREED' : 'REFUSED');
      return this.views.forClaimant(
        await this.repairs.after(claim, clock),
        clock(),
      );
    });
  }

  cancel(
    { actor, ...request }: ClaimCancelRequest,
    clock = () => new Date(),
  ): Promise<ClaimDetail> {
    return answerClaim(async () => {
      const { userId } = requireClaimant(actor);
      const reason = readText('reason', request.reason);
      const { claim } = await this.claims.change(
        {
          claimId: requireId(request.claimId),
          requesterId: userId,
          actorUserId: userId,
          request: ['CANCEL', reason],
          clock,
        },
        (found) => cancel(found, reason),
      );
      return this.views.forClaimant(claim, clock());
    });
  }
}
