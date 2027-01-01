import {
  CLAIM_CURRENT_SERIAL,
  CLAIM_REASONS,
  type ClaimState,
} from '@app/contracts';
import { Refusal } from '../../../shared/refusal';
import { isOver, type StoredRing } from './stored-claim';

interface EarlierClaim {
  readonly status: ClaimState;
  readonly resolution?: string;
}

/** Why a new claim is not possible for this ring now, or nothing. An ended warranty is no reason (AFT-03). */
export function ringRefusal(
  { orderStatus, serialNo }: Pick<StoredRing, 'orderStatus' | 'serialNo'>,
  claims: readonly EarlierClaim[],
): string | undefined {
  if (orderStatus !== 'COMPLETED' || !serialNo) {
    return CLAIM_REASONS.RING_NOT_DELIVERED;
  }
  if (claims.some((claim) => !isOver(claim))) return CLAIM_REASONS.ALREADY_OPEN;
  return claims.some(
    ({ status, resolution }) => status === 'CLOSED' && resolution === 'REFUND',
  )
    ? CLAIM_REASONS.RING_REFUNDED
    : undefined;
}

export function requireClaimable({
  ring,
  claims,
}: {
  readonly ring: Pick<StoredRing, 'orderStatus' | 'serialNo'>;
  readonly claims: readonly EarlierClaim[];
}): void {
  const refusal = ringRefusal(ring, claims);
  if (refusal) throw new Refusal(refusal);
}

/** The number the ring has now, if it is `asked`. Else the refusal says which one it is (AFT-17). */
export function requireSerial(
  { serialNo }: Pick<StoredRing, 'serialNo'>,
  asked: string | undefined,
): string {
  if (serialNo && serialNo === asked) return serialNo;
  throw new Refusal(
    CLAIM_REASONS.SERIAL_REPLACED,
    serialNo
      ? [
          {
            code: CLAIM_CURRENT_SERIAL,
            message: serialNo,
            field: 'serialNo',
          },
        ]
      : undefined,
  );
}
