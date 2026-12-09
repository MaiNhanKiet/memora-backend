import { BadRequestException } from '@nestjs/common';
import type { WorkOrderPlanningOptionsQueryDto } from '../dto/work-orders.dto';

export type PlanningRoutesMode =
  | { kind: 'WORK_ORDER'; orderId: string; ringItemId: string }
  | { kind: 'TEMPLATE'; templateId: string; routeCode?: string };

/**
 * `GET admin/production/routes` has two mutually exclusive modes: the Work Order
 * planning options (orderId + ringItemId) and the ACTIVE route versions of a
 * ring template (templateId, optional routeCode).
 */
export function resolvePlanningRoutesMode(
  query: WorkOrderPlanningOptionsQueryDto,
): PlanningRoutesMode {
  const { orderId, ringItemId, templateId, routeCode } = query;
  const planning = orderId !== undefined || ringItemId !== undefined;
  if (templateId !== undefined) {
    if (planning) {
      throw new BadRequestException(
        'Use either orderId and ringItemId, or templateId, not both',
      );
    }
    return { kind: 'TEMPLATE', templateId, routeCode };
  }
  if (routeCode !== undefined) {
    throw new BadRequestException('routeCode requires templateId');
  }
  if (orderId === undefined || ringItemId === undefined) {
    throw new BadRequestException('Send orderId and ringItemId, or templateId');
  }
  return { kind: 'WORK_ORDER', orderId, ringItemId };
}
