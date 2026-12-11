import type { ClaimQcSizes } from './work-order.repository';
import type {
  ClaimExecutionContext,
  ClaimWorkBlocker,
  GetClaimFinanceStatusResponse,
  ProductionClaimContext,
} from '@app/contracts';

/**
 * The claim gates of a claim Work Order start and completion (AFTER-010), shared by the commands
 * (`requireClaimWork`) and the jeweler's read (Plan C J-04) so both say the same thing.
 */
type ClaimGate = Pick<
  ClaimExecutionContext,
  'status' | 'holder' | 'holderUserId' | 'processingStatus' | 'decisionEventId'
>;

/** The claim is being resolved and the ring is in this jeweler's custody. */
export function claimCustodyAllowsWork(
  claim: ClaimGate,
  jewelerId: string,
): boolean {
  return (
    claim.status === 'RESOLUTION_IN_PROGRESS' &&
    claim.holder === 'JEWELER' &&
    claim.holderUserId === jewelerId
  );
}

/** A service quote gates the work until it is paid. */
export function requiresPaidServiceQuote(claim: ClaimGate): boolean {
  return claim.processingStatus === 'WAITING_SERVICE_QUOTE';
}

/** The current approved quote is paid (same decision event as the claim). */
export function isServiceQuotePaid(
  claim: ClaimGate,
  finance: Pick<GetClaimFinanceStatusResponse, 'paid' | 'decisionEventId'>,
): boolean {
  return finance.paid && finance.decisionEventId === claim.decisionEventId;
}

/** `UNAVAILABLE` when Commerce did not answer the finance status. */
export type ClaimFinanceRead =
  | Pick<GetClaimFinanceStatusResponse, 'paid' | 'decisionEventId'>
  | 'UNAVAILABLE';

/**
 * J-04 / J-BE-05: what the jeweler sees about the claim of the Work Order. Never amounts. The
 * approved scope is the Manager's decision (code, service, reason); the original size is the
 * size of the ring's package and is shown only for a resize (targetSize set); measured sizes
 * come from the after-sales QC of this Work Order once it recorded them.
 */
export function claimWorkContext(input: {
  readonly claim: ClaimGate &
    Pick<
      ClaimExecutionContext,
      'serviceCode' | 'requestedSize' | 'decisionCode' | 'decisionReason'
    >;
  readonly claimType: string;
  readonly jewelerId: string;
  /** Read only when `requiresPaidServiceQuote`. */
  readonly finance?: ClaimFinanceRead;
  /** Target size of the ring's Production Package (the size it was made in). */
  readonly packageSize?: number;
  readonly qcSizes?: ClaimQcSizes;
}): ProductionClaimContext {
  const { claim, jewelerId, finance } = input;
  const holderIsMe =
    claim.holder === 'JEWELER' && claim.holderUserId === jewelerId;
  const quotePaid =
    requiresPaidServiceQuote(claim) && finance && finance !== 'UNAVAILABLE'
      ? isServiceQuotePaid(claim, finance)
      : undefined;
  const blockers: ClaimWorkBlocker[] = [];
  if (claim.status !== 'RESOLUTION_IN_PROGRESS')
    blockers.push('CLAIM_NOT_IN_RESOLUTION');
  if (!holderIsMe) blockers.push('RING_NOT_HELD_BY_ME');
  if (requiresPaidServiceQuote(claim)) {
    if (quotePaid === undefined) blockers.push('SERVICE_QUOTE_STATUS_UNKNOWN');
    else if (!quotePaid) blockers.push('SERVICE_QUOTE_UNPAID');
  }
  const resize = claim.requestedSize !== undefined;
  return {
    claimType: input.claimType,
    ...(claim.serviceCode && { serviceCode: claim.serviceCode }),
    ...(claim.decisionCode && { approvedDecisionCode: claim.decisionCode }),
    ...(claim.decisionCode &&
      claim.decisionReason && { approvedDecisionReason: claim.decisionReason }),
    ...(resize && { targetSize: claim.requestedSize }),
    ...(resize &&
      input.packageSize !== undefined &&
      input.packageSize > 0 && { originalSize: input.packageSize }),
    ...input.qcSizes,
    custodyHolder: claim.holder ?? 'NONE',
    holderIsMe,
    ...(quotePaid !== undefined && { quotePaid }),
    blockers,
  };
}
