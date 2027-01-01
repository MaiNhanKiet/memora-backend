import type { WorkOrderState } from '@app/contracts';
import type {
  ListedWorkOrder,
  StoredWorkOrder,
} from '../domain/stored-work-order';

export const WORK_ORDER_READER = Symbol('WORK_ORDER_READER');

export interface WorkOrderFilter {
  readonly status?: WorkOrderState;
  readonly jewelerUserId?: string;
  /** Today as `YYYY-MM-DD`: only open ones that should be done by now. */
  readonly lateOn?: string;
  readonly search?: string;
}

export interface WorkOrderReader {
  /** `jewelerUserId`: undefined for the work of somebody else. */
  find(
    id: string,
    jewelerUserId?: string,
  ): Promise<StoredWorkOrder | undefined>;
  /** The newest first. */
  list(
    filter: WorkOrderFilter,
    page: { readonly skip: number; readonly take: number },
  ): Promise<{ items: ListedWorkOrder[]; total: number }>;
}
