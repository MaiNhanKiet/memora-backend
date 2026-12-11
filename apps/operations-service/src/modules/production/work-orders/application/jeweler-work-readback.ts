import type {
  ProductionAttemptMaterial,
  ProductionQcRound,
  WorkOrderMaterialLine,
} from '@app/contracts';

/** J-05c: a resolved incident lets the step continue unless another one is still PENDING on it. */
export function markContinuable<T extends { stepId: string; status: string }>(
  incidents: readonly T[],
): (T & { canContinue: boolean })[] {
  const blocked = new Set(
    incidents
      .filter((incident) => incident.status === 'PENDING')
      .map((incident) => incident.stepId),
  );
  return incidents.map((incident) => ({
    ...incident,
    canContinue:
      incident.status === 'RESOLVED' && !blocked.has(incident.stepId),
  }));
}

export interface AttemptQcResult {
  readonly id: string;
  readonly workOrderId?: string;
  readonly result: string;
  readonly inspectedAt: string;
}

/**
 * J-05a: the QC round the Work Order completion submitted. `results` are the QC results of the
 * attempt in inspection order; a REWORK reuses the attempt, so its round follows the earlier ones.
 */
export function qcRoundOf(
  work: {
    readonly workOrderId: string;
    readonly attemptId: string;
    readonly attemptNo: number;
    readonly attemptStatus: string;
    readonly completedAt?: string;
  },
  results: readonly AttemptQcResult[],
): ProductionQcRound | undefined {
  if (!work.completedAt) return undefined;
  const base = { attemptId: work.attemptId, attemptNo: work.attemptNo };
  let index = -1;
  results.forEach((result, position) => {
    if (result.workOrderId === work.workOrderId) index = position;
  });
  const judged = results[index];
  if (judged) {
    return {
      ...base,
      round: index + 1,
      awaitingQc: false,
      qcResultId: judged.id,
      result: judged.result,
      inspectedAt: judged.inspectedAt,
    };
  }
  return {
    ...base,
    round: results.length + 1,
    awaitingQc: work.attemptStatus === 'AWAITING_QC',
  };
}

export interface PlannedMaterial {
  readonly allocationId: string;
  readonly kind: string;
  readonly quantity: number;
  readonly certifiedGemstoneId?: string;
  readonly stepId: string;
  readonly stepCode: string;
}

const HELD_ALLOCATION = new Set(['ALLOCATED', 'CONSUMED']);

/**
 * J-01: the attempt's plan (step snapshots) against what Commerce allocated to the attempt. An
 * allocation outside the plan is ADDITIONAL (for example allocated after a shortage was resolved).
 */
export function mergeMaterialLines(
  planned: readonly PlannedMaterial[],
  allocated: readonly ProductionAttemptMaterial[],
): WorkOrderMaterialLine[] {
  const byId = new Map(allocated.map((item) => [item.allocationId, item]));
  const plannedIds = new Set<string>();
  const lines: WorkOrderMaterialLine[] = [];
  for (const plan of planned) {
    if (plannedIds.has(plan.allocationId)) continue;
    plannedIds.add(plan.allocationId);
    const actual = byId.get(plan.allocationId);
    const held =
      actual && HELD_ALLOCATION.has(actual.status) ? actual.quantity : 0;
    const certifiedGemstoneId =
      plan.certifiedGemstoneId ?? actual?.certifiedGemstoneId;
    lines.push({
      allocationId: plan.allocationId,
      kind: actual?.kind ?? plan.kind,
      source: 'PLANNED',
      stepId: plan.stepId,
      stepCode: plan.stepCode,
      plannedQuantity: plan.quantity,
      allocatedQuantity: held,
      consumedQuantity: actual?.consumedQuantity ?? 0,
      missingQuantity: Math.max(plan.quantity - held, 0),
      ...(actual && { allocationStatus: actual.status }),
      ...(certifiedGemstoneId && { certifiedGemstoneId }),
      ...(actual?.gemstoneOptionId && {
        gemstoneOptionId: actual.gemstoneOptionId,
      }),
      ...(actual && identityOf(actual)),
    });
  }
  for (const actual of allocated) {
    if (plannedIds.has(actual.allocationId)) continue;
    lines.push({
      allocationId: actual.allocationId,
      kind: actual.kind,
      source: 'ADDITIONAL',
      plannedQuantity: 0,
      allocatedQuantity: HELD_ALLOCATION.has(actual.status)
        ? actual.quantity
        : 0,
      consumedQuantity: actual.consumedQuantity,
      missingQuantity: 0,
      allocationStatus: actual.status,
      ...(actual.certifiedGemstoneId && {
        certifiedGemstoneId: actual.certifiedGemstoneId,
      }),
      ...(actual.gemstoneOptionId && {
        gemstoneOptionId: actual.gemstoneOptionId,
      }),
      ...identityOf(actual),
    });
  }
  return lines;
}

/** J-BE-04: the Commerce identity of the allocation, copied as is (absent fields stay absent). */
function identityOf(
  actual: ProductionAttemptMaterial,
): Pick<
  WorkOrderMaterialLine,
  | 'displayName'
  | 'specification'
  | 'quantityUnit'
  | 'stockCode'
  | 'certificateProvider'
  | 'certificateNumber'
> {
  return {
    ...(actual.displayName && { displayName: actual.displayName }),
    ...(actual.specification && { specification: actual.specification }),
    ...(actual.quantityUnit && { quantityUnit: actual.quantityUnit }),
    ...(actual.stockCode && { stockCode: actual.stockCode }),
    ...(actual.certificateProvider && {
      certificateProvider: actual.certificateProvider,
    }),
    ...(actual.certificateNumber && {
      certificateNumber: actual.certificateNumber,
    }),
  };
}
