import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  WORK_ORDER_STATUSES,
  type DashboardJewelerLoad,
  type ProductionDashboard,
  type ProductionPackageDetail,
} from '@app/contracts';
import {
  PRODUCTION_INSIGHTS_REPOSITORY,
  type ProductionInsightsRepository,
  type ProductionPackageRecord,
} from './production-insights.repository';

const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Start (UTC instant) of the Asia/Ho_Chi_Minh calendar day containing `now`. */
export function vietnamDayStart(now: Date): Date {
  const local = now.getTime() + VIETNAM_OFFSET_MS;
  return new Date(
    local - (((local % DAY_MS) + DAY_MS) % DAY_MS) - VIETNAM_OFFSET_MS,
  );
}

const num = (value: { toString(): string } | null) =>
  value === null ? undefined : Number(value.toString());

const json = (value: unknown) =>
  value === null || value === undefined ? undefined : JSON.stringify(value);

function toPackage(row: ProductionPackageRecord): ProductionPackageDetail {
  return {
    packageId: row.id,
    packageNo: row.package_no,
    ringItemId: row.ring_item_id,
    designLockId: row.design_lock_id,
    ringItemVersionId: row.ring_item_version_id,
    templateVariantId: row.template_variant_id,
    laserProcessProfileId: row.laser_process_profile_id ?? undefined,
    effectiveWallThicknessMm: num(row.effective_wall_thickness_mm),
    maxSafeEngravingDepthMm: num(row.max_safe_engraving_depth_mm),
    expectedEngravingDepthMm: num(row.expected_engraving_depth_mm),
    depthToleranceMm: num(row.depth_tolerance_mm),
    laserProcessSnapshotJson: json(row.laser_process_snapshot_json),
    placementSnapshotJson: json(row.placement_snapshot_json),
    packageVersion: row.package_version,
    status: row.status,
    hasLaserSvg: row.has_laser_svg,
    hasLaserDxf: row.has_laser_dxf,
    mappingVersion: row.mapping_version ?? undefined,
    fileChecksum: row.file_checksum,
    generatedByUserId: row.generated_by_user_id ?? undefined,
    generatedAt: row.generated_at.toISOString(),
    supersedesPackageId: row.supersedes_package_id ?? undefined,
    createdAt: row.created_at.toISOString(),
    workOrders: row.work_orders.map((w) => ({
      workOrderId: w.id,
      workOrderNo: w.work_order_no,
      status: w.status,
    })),
  };
}

@Injectable()
export class ProductionInsightsUseCases {
  constructor(
    @Inject(PRODUCTION_INSIGHTS_REPOSITORY)
    private readonly insights: ProductionInsightsRepository,
  ) {}

  async getPackage(packageId: string): Promise<ProductionPackageDetail> {
    if (typeof packageId !== 'string' || !isUUID(packageId)) {
      throw new BadRequestException('Invalid Production Package id');
    }
    const row = await this.insights.findPackage(packageId.toLowerCase());
    if (!row) throw new NotFoundException('PRODUCTION_PACKAGE_NOT_FOUND');
    return toPackage(row);
  }

  async dashboard(now = new Date()): Promise<ProductionDashboard> {
    const todayStart = vietnamDayStart(now);
    const last7DaysStart = new Date(todayStart.getTime() - 6 * DAY_MS);
    const data = await this.insights.dashboard({ todayStart, last7DaysStart });
    const counts = new Map(
      data.workOrdersByStatus.map((row) => [row.status, row.count]),
    );
    const load = new Map<string, DashboardJewelerLoad>();
    const slot = (jewelerId: string) => {
      let entry = load.get(jewelerId);
      if (!entry) {
        entry = { jewelerId, assigned: 0, inProgress: 0 };
        load.set(jewelerId, entry);
      }
      return entry;
    };
    for (const row of data.assignedByJeweler)
      slot(row.jewelerId).assigned = row.count;
    for (const row of data.inProgressByJeweler)
      slot(row.jewelerId).inProgress = row.count;
    return {
      workOrdersByStatus: WORK_ORDER_STATUSES.map((status) => ({
        status,
        count: counts.get(status) ?? 0,
      })),
      completedToday: data.completedToday,
      completedLast7Days: data.completedLast7Days,
      awaitingQc: data.awaitingQc,
      awaitingQcRecheck: data.awaitingQcRecheck,
      openExceptionsPending: data.openExceptionsPending,
      openExceptionsApproved: data.openExceptionsApproved,
      jewelerLoad: [...load.values()].sort((a, b) =>
        a.jewelerId.localeCompare(b.jewelerId),
      ),
      generatedAt: now.toISOString(),
    };
  }
}
