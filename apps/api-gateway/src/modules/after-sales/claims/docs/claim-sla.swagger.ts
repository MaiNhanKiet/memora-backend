import {
  BusinessHolidayDto,
  CreatedBusinessHolidayDto,
  DeletedBusinessHolidayDto,
} from '../dto/claim-sla.dto';
import { ClaimSlaMilestoneDto } from '../dto/claims.dto';
import { claimDocs } from './claims.swagger';

const SLA_RULES =
  'Needs CLAIM_DECIDE. Milestones: TRIAGE 1 business day from submission, DECISION 2 from leaving triage, ' +
  'INSPECTION 3 from the ring being received for inspection, QUOTE 2 from the paid-maintenance decision, COMPLETION = target_completion_at. ' +
  'A business day is Monday to Saturday in Asia/Ho_Chi_Minh minus the configured holidays; the due time is the end (23:59:59.999) of the N-th business day after the start day.';

export const ApiPauseClaimSla = () =>
  claimDocs(
    '[AFTER-SLA-1] Pause a claim SLA milestone',
    ClaimSlaMilestoneDto,
    200,
    {
      resource: true,
      conflict:
        'SLA_ALREADY_PAUSED: the milestone is already paused. SLA_MILESTONE_MET: the milestone is already met',
      description:
        SLA_RULES +
        ' Pause only while the milestone waits for the customer; the reason is required (1-500) and audited as an SLA_PAUSED claim event. 404 SLA_MILESTONE_NOT_FOUND: the scan has not created that milestone yet.',
    },
  );

export const ApiResumeClaimSla = () =>
  claimDocs(
    '[AFTER-SLA-2] Resume a claim SLA milestone',
    ClaimSlaMilestoneDto,
    200,
    {
      resource: true,
      conflict:
        'SLA_NOT_PAUSED: the milestone is not paused. SLA_MILESTONE_MET: the milestone is already met',
      description:
        SLA_RULES +
        ' The paused wall time is added to dueAt and an overdue flag is cleared when dueAt is no longer past. Audited as an SLA_RESUMED claim event.',
    },
  );

export const ApiListBusinessHolidays = () =>
  claimDocs('[AFTER-SLA-3] List business holidays', BusinessHolidayDto, 200, {
    description:
      'Needs CLAIM_DECIDE. Holidays are excluded from SLA business days. Optional year filter.',
  });

export const ApiCreateBusinessHoliday = () =>
  claimDocs(
    '[AFTER-SLA-4] Add a business holiday',
    CreatedBusinessHolidayDto,
    201,
    {
      conflict: 'HOLIDAY_EXISTS: that date is already a holiday',
      description:
        'Needs CLAIM_DECIDE. The change also moves the due time of milestones the scan has not met yet. ' +
        'The same list closes home delivery on that date (B4): customers can no longer book it. ' +
        'Home deliveries already SCHEDULED on that date are kept (never cancelled automatically); ' +
        'affectedDeliveryCount and affectedOrderIds list them so the Manager can handle them.',
    },
  );

export const ApiDeleteBusinessHoliday = () =>
  claimDocs(
    '[AFTER-SLA-5] Remove a business holiday',
    DeletedBusinessHolidayDto,
    200,
    {
      resource: true,
      description:
        'Needs CLAIM_DECIDE. The path segment is the holiday id (uuid) or its date (YYYY-MM-DD). 404 HOLIDAY_NOT_FOUND.',
    },
  );
