import { Prisma } from '../../../../../generated/prisma/client';

/** Every request with the stage of `stageOf` and the time of `waitingSince`. */
export const STAGED_REQUESTS = Prisma.sql`
  SELECT r.id, r.ring_design_id, d.status AS design_status,
    CASE
      WHEN last.id IS NOT NULL AND NOT last.waits THEN 'QUOTED'
      WHEN r.status = 'PENDING' THEN 'WAITING_REVIEW'
      WHEN r.status = 'APPROVED' THEN 'WAITING_PRICE'
      ELSE r.status
    END AS stage,
    CASE
      WHEN last.waits THEN COALESCE(last.responded_at, last.valid_until)
      ELSE r.created_at
    END AS waiting_since
  FROM design.quote_requests r
  JOIN design.ring_designs d ON d.id = r.ring_design_id
  LEFT JOIN LATERAL (
    SELECT q.id, q.responded_at, q.valid_until,
      q.status = 'EXPIRED' AND q.reason IS NOT NULL AS waits
    FROM design.quotes q WHERE q.quote_request_id = r.id
    ORDER BY q.created_at DESC, q.id DESC LIMIT 1) last ON TRUE`;
