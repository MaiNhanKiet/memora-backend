import type {
  ListWorkOrderHistoryResponse,
  ProductionIncident,
  WorkOrderHistoryDetail,
  WorkOrderHistoryItem,
  WorkOrderHistoryQcRound,
} from '@app/contracts';
import type { StoredQcEvidence } from '../../final-qc/application/final-qc-evidence.use-case';
import type { PlannedMaterial } from './jeweler-work-readback';

export const JEWELER_WORK_READS = Symbol('JEWELER_WORK_READS');

/** J-03: how far back the jeweler's Work Order history goes. */
export const WORK_ORDER_HISTORY_DAYS = 90;

/** J-01: the assigned Work Order's current attempt and its plan, before Commerce is asked. */
export interface WorkOrderMaterialScope {
  readonly workOrderId: string;
  readonly orderId: string;
  readonly ringItemId: string;
  readonly attemptId: string;
  /** Materials in the step snapshots of every Work Order of the attempt. */
  readonly planned: PlannedMaterial[];
  /** MATERIAL_SHORTAGE incidents of the Work Order, open and resolved. */
  readonly shortageReports: ProductionIncident[];
}

/** J-BE-06: a history item plus the package's ring version, used only to match Commerce labels. */
export type HistoryItemRecord = WorkOrderHistoryItem & {
  readonly ringItemVersionId?: string;
};
export type ListHistoryRecord = Omit<ListWorkOrderHistoryResponse, 'items'> & {
  items: HistoryItemRecord[];
};
export type HistoryDetailRecord = Omit<
  WorkOrderHistoryDetail,
  'workOrder' | 'qcRounds'
> & {
  workOrder: HistoryItemRecord;
  /** J-BE-08: `storedEvidence` is internal; the use case turns it into presigned `evidence`. */
  qcRounds: (WorkOrderHistoryQcRound & {
    readonly storedEvidence?: readonly StoredQcEvidence[];
  })[];
};

/** Plan C read models of the jeweler app. Every read is scoped to the jeweler's own assignments. */
export interface JewelerWorkReadsRepository {
  /** Same scope as the assigned detail (ACTIVE assignment); anything else is 404. */
  findMaterialScope(
    workOrderId: string,
    jewelerId: string,
  ): Promise<WorkOrderMaterialScope>;
  /** Work Orders with an ACTIVE or ENDED assignment of the jeweler, active since `since`. */
  listHistory(
    jewelerId: string,
    since: Date,
    page: number,
    limit: number,
  ): Promise<ListHistoryRecord>;
  /** One Work Order of `listHistory`; anything else is 404. */
  getHistory(
    workOrderId: string,
    jewelerId: string,
    since: Date,
  ): Promise<HistoryDetailRecord>;
}
