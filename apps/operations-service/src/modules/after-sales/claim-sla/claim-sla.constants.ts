import { memoraQueueName } from '@app/queue';

/** BullMQ queue of the claim SLA scan (MF04 5.3, decision L6). */
export const CLAIM_SLA_QUEUE = memoraQueueName('after-sales', 'claim-sla');
export const CLAIM_SLA_SCAN_JOB_NAME = 'scan';
export const CLAIM_SLA_SCAN_SCHEDULER_ID = 'claim-sla-scan-every-15-minutes';
export const CLAIM_SLA_SCAN_INTERVAL_MS = 15 * 60 * 1000;
