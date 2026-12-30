import { Inject, Injectable } from '@nestjs/common';
import { computeTotalPages, getPaginationOffset } from '@app/common';
import {
  CLAIM_REASONS,
  type ClaimableRingListResponse,
  type ClaimCallerRequest,
  type ClaimDetail,
  type ClaimListItem,
  type ClaimRequest,
  type OwnClaimListRequest,
  type PaginatedGrpcResult,
} from '@app/contracts';
import { AssetFiles } from '../../../shared/experience-grpc/asset-files';
import { AssetLinks } from '../../../shared/experience-grpc/asset-links';
import { Refusal } from '../../../shared/refusal';
import { vietnamDate } from '../../../shared/vietnam-day';
import { requireId } from '../../claims-shared/application/claim-input';
import { answerClaim } from '../../claims-shared/application/claim-refusals';
import {
  CLAIM_RINGS,
  CLAIM_STORE,
  type ClaimRings,
  type ClaimStore,
} from '../../claims-shared/application/claim-store.port';
import {
  toClaimedRing,
  ownerDecides,
  toListItem,
} from '../../claims-shared/application/claim-view';
import { ClaimViews } from '../../claims-shared/application/claim-views';
import {
  requireAccount,
  requireClaimant,
} from '../../claims-shared/application/claimant';
import { actionsOf } from '../../claims-shared/domain/claim-steps';
import { isUnderWarranty } from '../../claims-shared/domain/repair-offers';
import { ringRefusal } from '../../claims-shared/domain/ring-refusal';
import { isOver } from '../../claims-shared/domain/stored-claim';

@Injectable()
export class OwnClaimsQueries {
  constructor(
    @Inject(CLAIM_STORE) private readonly claims: ClaimStore,
    @Inject(CLAIM_RINGS) private readonly rings: ClaimRings,
    private readonly views: ClaimViews,
    private readonly files: AssetFiles,
  ) {}

  claimableRings(
    { actor }: ClaimCallerRequest,
    clock = () => new Date(),
  ): Promise<ClaimableRingListResponse> {
    return answerClaim(async () => {
      const { userId } = requireAccount(actor);
      const links = new AssetLinks();
      const now = clock();
      const items = (await this.rings.ofBuyer(userId)).map(
        ({ ring, claims }) => {
          const { warrantyExpiresAt } = ring;
          return {
            ringItemId: ring.id,
            ring: toClaimedRing(ring, ring.serialNo ?? '', true, links),
            receivedAt: ring.completedAt?.toISOString(),
            underWarranty: isUnderWarranty(
              {
                warrantyUntil:
                  warrantyExpiresAt && vietnamDate(warrantyExpiresAt),
              },
              now,
            ),
            openClaimId: claims.find(
              (claim) =>
                !isOver(claim) &&
                (claim.requester.userId === userId || claim.isShownToOwner),
            )?.id,
            refusal: ringRefusal(ring, claims),
          };
        },
      );
      await this.files.attachPrivateUrls(links.all);
      return { items };
    });
  }

  list(
    { actor, pagination: { page, limit }, open }: OwnClaimListRequest,
    clock = () => new Date(),
  ): Promise<PaginatedGrpcResult<ClaimListItem>> {
    return answerClaim(async () => {
      const { userId } = requireClaimant(actor);
      const { items, total } = await this.claims.list(
        { claimantId: userId, isOpen: open, now: clock() },
        getPaginationOffset(page, limit),
      );
      return {
        data: items.map((claim) => {
          const viewer = {
            isRequester: claim.requester.userId === userId,
            isOwner: claim.ownerId === userId,
          };
          return {
            ...toListItem(claim),
            actions: actionsOf(viewer, claim),
            ownerDecides: ownerDecides(claim, viewer),
          };
        }),
        pagination: {
          page,
          limit,
          total,
          totalPages: computeTotalPages(total, limit),
        },
      };
    });
  }

  get(
    { actor, claimId }: ClaimRequest,
    clock = () => new Date(),
  ): Promise<ClaimDetail> {
    return answerClaim(async () => {
      const { userId } = requireClaimant(actor);
      const claim = await this.claims.find({
        claimId: requireId(claimId),
        claimantId: userId,
      });
      if (!claim) throw new Refusal(CLAIM_REASONS.NOT_FOUND);
      return this.views.forClaimant(claim, userId, clock());
    });
  }
}
