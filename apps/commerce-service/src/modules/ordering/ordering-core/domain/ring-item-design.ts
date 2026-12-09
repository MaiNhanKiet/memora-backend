/** V1/V2 design revisions (plan design-review-v1-v2, 2026-12-09). Pure rules, no Nest or Prisma. */

export const DESIGN_PHASE_ORDER_STATUS = 'DESIGN_IN_PROGRESS';
export const CUSTOMER_EDIT_QUOTA = 1;

export type DesignRevisionKind =
  'INITIAL' | 'CUSTOMER_EDIT' | 'MANAGER_REQUESTED';

export const OPEN_DRAFT_STATUSES: readonly string[] = [
  'DRAFT',
  'READY_FOR_REVIEW',
];

export interface DesignVersionFacts {
  readonly id: string;
  readonly status: string;
  readonly revisionKind: string;
  readonly submittedAt?: Date | null;
  readonly customerConfirmedAt?: Date | null;
  readonly parentVersionId?: string | null;
}

export interface DesignEditState {
  readonly customerEditQuota: number;
  readonly customerEditUsed: number;
  readonly canOpenCustomerEdit: boolean;
  readonly canOpenRequestedRevision: boolean;
  readonly canDiscardDraft: boolean;
  readonly canConfirm: boolean;
  readonly openDraftVersionId?: string;
  readonly confirmedAt?: Date;
  readonly locked: boolean;
}

/** Quota is spent only when a CUSTOMER_EDIT version was successfully submitted. */
export function countCustomerEditsUsed(
  versions: readonly DesignVersionFacts[],
): number {
  return versions.filter(
    (v) => v.revisionKind === 'CUSTOMER_EDIT' && v.submittedAt,
  ).length;
}

export type OpenDraftDecision =
  | { readonly ok: true; readonly kind: 'CUSTOMER_EDIT' | 'MANAGER_REQUESTED' }
  | {
      readonly ok: false;
      readonly code:
        | 'DESIGN_EDIT_NOT_ALLOWED'
        | 'DESIGN_EDIT_QUOTA_USED'
        | 'DESIGN_IN_REVIEW'
        | 'DESIGN_DRAFT_OPEN';
    };

/**
 * Decides whether a revision draft may be opened from `base` (the current version) and of which
 * kind. `requestedKind` is optional; a kind that does not match the base status is rejected.
 */
export function decideOpenDraft(params: {
  readonly orderStatus: string;
  readonly base: Pick<
    DesignVersionFacts,
    'status' | 'customerConfirmedAt' | 'revisionKind'
  >;
  readonly customerEditsUsed: number;
  readonly requestedKind?: string;
}): OpenDraftDecision {
  const { base, orderStatus, customerEditsUsed, requestedKind } = params;
  if (OPEN_DRAFT_STATUSES.includes(base.status)) {
    return { ok: false, code: 'DESIGN_DRAFT_OPEN' };
  }
  if (base.status === 'IN_REVIEW') {
    return { ok: false, code: 'DESIGN_IN_REVIEW' };
  }
  const kind =
    base.status === 'CHANGES_REQUESTED' ? 'MANAGER_REQUESTED' : 'CUSTOMER_EDIT';
  if (
    (requestedKind !== undefined &&
      requestedKind !== '' &&
      requestedKind !== kind) ||
    orderStatus !== DESIGN_PHASE_ORDER_STATUS ||
    !['SUBMITTED', 'MANAGER_APPROVED', 'CHANGES_REQUESTED'].includes(
      base.status,
    ) ||
    (kind === 'CUSTOMER_EDIT' && base.customerConfirmedAt)
  ) {
    return { ok: false, code: 'DESIGN_EDIT_NOT_ALLOWED' };
  }
  if (kind === 'CUSTOMER_EDIT' && customerEditsUsed >= CUSTOMER_EDIT_QUOTA) {
    return { ok: false, code: 'DESIGN_EDIT_QUOTA_USED' };
  }
  return { ok: true, kind };
}

/** State driving the FE buttons for a FINGERPRINT / SOUNDWAVE ring item. */
export function computeDesignEditState(params: {
  readonly orderStatus: string;
  readonly currentVersionId?: string;
  readonly versions: readonly DesignVersionFacts[];
}): DesignEditState {
  const current = params.versions.find((v) => v.id === params.currentVersionId);
  const used = countCustomerEditsUsed(params.versions);
  const designPhase = params.orderStatus === DESIGN_PHASE_ORDER_STATUS;
  const openDraft =
    current && OPEN_DRAFT_STATUSES.includes(current.status)
      ? current
      : undefined;
  const confirmedAt = current?.customerConfirmedAt ?? undefined;
  const decision = current
    ? decideOpenDraft({
        orderStatus: params.orderStatus,
        base: current,
        customerEditsUsed: used,
      })
    : undefined;
  return {
    customerEditQuota: CUSTOMER_EDIT_QUOTA,
    customerEditUsed: used,
    canOpenCustomerEdit:
      decision?.ok === true && decision.kind === 'CUSTOMER_EDIT',
    canOpenRequestedRevision:
      decision?.ok === true && decision.kind === 'MANAGER_REQUESTED',
    canDiscardDraft:
      designPhase &&
      openDraft !== undefined &&
      Boolean(openDraft.parentVersionId),
    canConfirm:
      designPhase && current?.status === 'MANAGER_APPROVED' && !confirmedAt,
    ...(openDraft ? { openDraftVersionId: openDraft.id } : {}),
    ...(confirmedAt ? { confirmedAt } : {}),
    locked: !designPhase,
  };
}

/**
 * Order statuses before the customer's Final Confirmation (CQ04, 2026-12-09). Digital Memory of a
 * FINGERPRINT / SOUNDWAVE ring item may be switched on its own while the order is in one of them:
 * the change is written on the current version, opens no draft, does not use the customer edit
 * quota and does not change the price.
 */
export const MEMORY_CHANGE_ORDER_STATUSES: readonly string[] = [
  'AWAITING_P1',
  'DESIGN_IN_PROGRESS',
  'PENDING_FINAL_QUOTE',
  'AWAITING_FINAL_CONFIRMATION',
];

export type MemoryChangeDecision =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly code: 'MEMORY_REQUIRES_PERSONALIZATION' | 'MEMORY_CHANGE_LOCKED';
    };

/** Whether `memoryEnabled` alone may be set on the current version of a ring item. */
export function decideMemoryChange(params: {
  readonly personalizationPackage: string;
  readonly orderStatus: string;
  readonly memoryEnabled: boolean;
}): MemoryChangeDecision {
  if (
    params.memoryEnabled &&
    !['FINGERPRINT', 'SOUNDWAVE'].includes(params.personalizationPackage)
  ) {
    return { ok: false, code: 'MEMORY_REQUIRES_PERSONALIZATION' };
  }
  if (!MEMORY_CHANGE_ORDER_STATUSES.includes(params.orderStatus)) {
    return { ok: false, code: 'MEMORY_CHANGE_LOCKED' };
  }
  return { ok: true };
}

/** Largest value of ring_item_versions.target_size NUMERIC(6,2). */
const MAX_TARGET_SIZE = 9999.99;

/** A target size the customer may write: a finite number above 0 that fits the column. */
export function isValidTargetSize(targetSize: number): boolean {
  return (
    Number.isFinite(targetSize) &&
    targetSize > 0 &&
    targetSize <= MAX_TARGET_SIZE
  );
}
