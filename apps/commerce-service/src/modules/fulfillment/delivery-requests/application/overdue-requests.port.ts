import type { DeliveryRequest } from '@app/contracts';
import type { DeliveredOrder } from '../../../shared/deliveries/delivery-notices';

export const OVERDUE_REQUESTS = Symbol('OVERDUE_REQUESTS');

/** Both are `HH:mm`, from the settings. */
export interface AnswerTimes {
  readonly sameDayCutoffTime: string;
  readonly cutoffTime: string;
}

export interface OverdueRequests {
  /** Open ones whose time is over. */
  find(times: AnswerTimes, now: Date): Promise<string[]>;
  /** REJECTED by the system. Undefined: it was answered meanwhile, by a person or by another process. */
  end(
    requestId: string,
    times: AnswerTimes,
    clock: () => Date,
  ): Promise<
    | { readonly order: DeliveredOrder; readonly request: DeliveryRequest }
    | undefined
  >;
}
