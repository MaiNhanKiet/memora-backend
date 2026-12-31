import { Injectable } from '@nestjs/common';
import { Subject } from 'rxjs';

export type RingsChange =
  | {
      readonly kind: 'CUSTOMER_DONE';
      readonly orderId: string;
      /** Absent: every ring of the order. */
      readonly ringItemId?: string;
    }
  | { readonly kind: 'PARTS_CAME' };

/**
 * Says that rings may have become ready to be made. Call it after the commit; nobody waits for what
 * Production does with it.
 */
@Injectable()
export class ReadyRings {
  private readonly subject = new Subject<RingsChange>();
  readonly changes = this.subject.asObservable();

  /** The deposit is paid, or the engravings of a ring are confirmed. */
  customerDone(orderId: string, ringItemId?: string): void {
    this.subject.next({ kind: 'CUSTOMER_DONE', orderId, ringItemId });
  }

  /** The stock changed, or a blank from the workshop is fine. */
  partsCame(): void {
    this.subject.next({ kind: 'PARTS_CAME' });
  }
}
