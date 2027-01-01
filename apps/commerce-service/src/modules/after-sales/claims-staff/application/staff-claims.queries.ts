import { Inject, Injectable } from '@nestjs/common';
import { computeTotalPages, getPaginationOffset } from '@app/common';
import {
  CLAIM_LIMITS,
  CLAIM_REASONS,
  CLAIM_STATES,
  CLAIM_WAITS,
  type ClaimEventListResponse,
  type ClaimListItem,
  type ClaimRequest,
  type ClaimResolution,
  type ClaimRingLookup,
  type ClaimRingLookupRequest,
  type ClaimStaffDetail,
  type ClaimStaffListRequest,
  type ClaimStageCounts,
  type ClaimState,
  type PaginatedGrpcResult,
} from '@app/contracts';
import { AssetFiles } from '../../../shared/experience-grpc/asset-files';
import { AssetLinks } from '../../../shared/experience-grpc/asset-links';
import { Refusal } from '../../../shared/refusal';
import { vietnamDate } from '../../../shared/vietnam-day';
import {
  readText,
  requireId,
  requireOneOf,
  requireText,
} from '../../claims-shared/application/claim-input';
import { answerClaim } from '../../claims-shared/application/claim-refusals';
import { ClaimSettings } from '../../claims-shared/application/claim-settings';
import {
  CLAIM_RINGS,
  CLAIM_STORE,
  type ClaimRings,
  type ClaimStore,
  type ListedClaim,
} from '../../claims-shared/application/claim-store.port';
import {
  toClaimedRing,
  toFee,
  toListItem,
} from '../../claims-shared/application/claim-view';
import {
  ClaimViews,
  toServiceOptions,
} from '../../claims-shared/application/claim-views';
import { isOverdue } from '../../claims-shared/domain/claim-steps';
import { isUnderWarranty } from '../../claims-shared/domain/repair-offers';
import { ringRefusal } from '../../claims-shared/domain/ring-refusal';

/** The Gateway has checked `claim.intake`. */
@Injectable()
export class StaffClaimsQueries {
  constructor(
    @Inject(CLAIM_STORE) private readonly claims: ClaimStore,
    @Inject(CLAIM_RINGS) private readonly rings: ClaimRings,
    private readonly settings: ClaimSettings,
    private readonly views: ClaimViews,
    private readonly files: AssetFiles,
  ) {}

  lookUpRing(
    request: ClaimRingLookupRequest,
    clock = () => new Date(),
  ): Promise<ClaimRingLookup> {
    return answerClaim(async () => {
      const serialNo = readSerial(request.serialNo);
      const found = await this.rings.bySerial(serialNo);
      if (!found) throw new Refusal(CLAIM_REASONS.RING_NOT_FOUND);
      const { ring, claims } = found;
      const now = clock();
      const offers = await this.claims.offers(ring, {
        now,
        serviceWarrantyDays: await this.settings.serviceWarrantyDays(),
      });
      const isReplaced = ring.serialNo !== serialNo;
      const links = new AssetLinks();
      const view = toClaimedRing(ring, serialNo, true, links);
      await this.files.attachPrivateUrls(links.all);
      const today = vietnamDate(now);
      return {
        ringItemId: ring.id,
        ring: view,
        ownerName: ring.owner.fullName,
        receivedAt: ring.completedAt?.toISOString(),
        underWarranty: isUnderWarranty(offers, now),
        services: toServiceOptions(offers, now).filter(
          ({ serviceWarrantyUntil }) =>
            serviceWarrantyUntil !== undefined && today <= serviceWarrantyUntil,
        ),
        refusal: isReplaced
          ? CLAIM_REASONS.SERIAL_REPLACED
          : ringRefusal(ring, claims),
        currentSerialNo: isReplaced ? ring.serialNo : undefined,
        claims: claims.map((claim) => toStaffItem(claim, now)),
      };
    });
  }

  list(
    { pagination: { page, limit }, ...request }: ClaimStaffListRequest,
    clock = () => new Date(),
  ): Promise<PaginatedGrpcResult<ClaimListItem>> {
    return answerClaim(async () => {
      const now = clock();
      const { status, waiting } = request;
      const { items, total } = await this.claims.list(
        {
          status: status && requireOneOf('status', status, CLAIM_STATES),
          waiting: waiting && requireOneOf('waiting', waiting, CLAIM_WAITS),
          search: readText(
            'search',
            request.search,
            CLAIM_LIMITS.SEARCH_LENGTH,
          ),
          now,
        },
        getPaginationOffset(page, limit),
      );
      return {
        data: items.map((claim) => toStaffItem(claim, now)),
        pagination: {
          page,
          limit,
          total,
          totalPages: computeTotalPages(total, limit),
        },
      };
    });
  }

  async count(clock = () => new Date()): Promise<ClaimStageCounts> {
    const { byStatus, overdue, needsManager } =
      await this.claims.counts(clock());
    const of = (status: ClaimState) => byStatus.get(status) ?? 0;
    return {
      submitted: of('SUBMITTED'),
      needsInfo: of('NEEDS_INFO'),
      waitingProduct: of('WAITING_PRODUCT'),
      underReview: of('UNDER_REVIEW'),
      waitingConfirmation: of('WAITING_CONFIRMATION'),
      inProcess: of('IN_PROCESS'),
      refundPending: of('REFUND_PENDING'),
      readyForHandover: of('READY_FOR_HANDOVER'),
      closed: of('CLOSED'),
      rejected: of('REJECTED'),
      cancelled: of('CANCELLED'),
      overdue,
      needsManager,
    };
  }

  get(
    { claimId }: ClaimRequest,
    clock = () => new Date(),
  ): Promise<ClaimStaffDetail> {
    return answerClaim(async () => {
      const claim = await this.claims.find({ claimId: requireId(claimId) });
      if (!claim) throw new Refusal(CLAIM_REASONS.NOT_FOUND);
      return this.views.forStaff(claim, clock());
    });
  }

  events({ claimId }: ClaimRequest): Promise<ClaimEventListResponse> {
    return answerClaim(async () => {
      const history = await this.claims.history(requireId(claimId));
      if (!history) throw new Refusal(CLAIM_REASONS.NOT_FOUND);
      return {
        items: history.map(({ id, action, at, actor, changes }) => {
          // For the check that a step was sent twice, and for a repair that is stopped.
          const { request: _request, taken_out: _rows, ...shown } = changes;
          return {
            eventId: id,
            action,
            at: at.toISOString(),
            actor: actor && { ...actor },
            changesJson:
              Object.keys(shown).length > 0 ? JSON.stringify(shown) : undefined,
          };
        }),
      };
    });
  }
}

/** Typed from the inside of a ring. */
export function readSerial(value: string): string {
  return requireText(
    'serialNo',
    value,
    CLAIM_LIMITS.SERIAL_LENGTH,
  ).toUpperCase();
}

function toStaffItem(claim: ListedClaim, now: Date): ClaimListItem {
  const { requester } = claim;
  return {
    ...toListItem(claim),
    staff: {
      requesterName: requester.fullName,
      requesterPhone: requester.phone,
      requesterEmail: requester.email,
      dueAt: claim.dueAt?.toISOString(),
      overdue: isOverdue(claim, now),
      needsManager: claim.isEscalated,
      fee: toFee(claim, claim.feePaidAt),
      resolution: claim.resolution as ClaimResolution | undefined,
    },
  };
}
