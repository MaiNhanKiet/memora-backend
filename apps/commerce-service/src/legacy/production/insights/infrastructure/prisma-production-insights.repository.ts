import { Injectable } from '@nestjs/common';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type {
  DashboardAggregates,
  DashboardWindow,
  ProductionInsightsRepository,
  ProductionPackageRecord,
} from '../application/production-insights.repository';

@Injectable()
export class PrismaProductionInsightsRepository implements ProductionInsightsRepository {
  constructor(private readonly prisma: LegacyPrismaService) {}

  async findPackage(
    packageId: string,
  ): Promise<ProductionPackageRecord | null> {
    const row = await this.prisma.production_packages.findUnique({
      where: { id: packageId },
      select: {
        id: true,
        package_no: true,
        ring_item_id: true,
        design_lock_id: true,
        ring_item_version_id: true,
        template_variant_id: true,
        laser_process_profile_id: true,
        effective_wall_thickness_mm: true,
        max_safe_engraving_depth_mm: true,
        expected_engraving_depth_mm: true,
        depth_tolerance_mm: true,
        laser_process_snapshot_json: true,
        placement_snapshot_json: true,
        package_version: true,
        status: true,
        laser_svg_asset_key: true,
        laser_dxf_asset_key: true,
        mapping_version: true,
        file_checksum: true,
        generated_by_user_id: true,
        generated_at: true,
        supersedes_package_id: true,
        created_at: true,
        work_orders: {
          select: { id: true, work_order_no: true, status: true },
          orderBy: { created_at: 'asc' },
        },
      },
    });
    if (!row) return null;
    const { laser_svg_asset_key, laser_dxf_asset_key, ...rest } = row;
    return {
      ...rest,
      has_laser_svg: !!laser_svg_asset_key,
      has_laser_dxf: !!laser_dxf_asset_key,
    };
  }

  async dashboard(window: DashboardWindow): Promise<DashboardAggregates> {
    const activeLoad = (status: 'ASSIGNED' | 'IN_PROGRESS') =>
      this.prisma.work_order_assignments.groupBy({
        by: ['jeweler_user_id'],
        where: { status: 'ACTIVE', work_orders: { status } },
        _count: { _all: true },
      });
    const [
      byStatus,
      completedToday,
      completedLast7Days,
      awaitingQc,
      awaitingQcRecheck,
      pending,
      approved,
      assigned,
      inProgress,
    ] = await Promise.all([
      this.prisma.work_orders.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      this.prisma.work_orders.count({
        where: {
          status: 'COMPLETED',
          completed_at: { gte: window.todayStart },
        },
      }),
      this.prisma.work_orders.count({
        where: {
          status: 'COMPLETED',
          completed_at: { gte: window.last7DaysStart },
        },
      }),
      this.prisma.production_attempts.count({
        where: { status: 'AWAITING_QC' },
      }),
      this.prisma.production_attempts.count({
        where: {
          status: 'AWAITING_QC',
          qc_results: { some: { result: 'FAIL' } },
        },
      }),
      this.prisma.production_exceptions.count({
        where: { status: 'PENDING' },
      }),
      this.prisma.production_exceptions.count({
        where: { status: 'APPROVED' },
      }),
      activeLoad('ASSIGNED'),
      activeLoad('IN_PROGRESS'),
    ]);
    const toLoad = (
      rows: { jeweler_user_id: string; _count: { _all: number } }[],
    ) =>
      rows.map((r) => ({ jewelerId: r.jeweler_user_id, count: r._count._all }));
    return {
      workOrdersByStatus: byStatus.map((r) => ({
        status: r.status,
        count: r._count._all,
      })),
      completedToday,
      completedLast7Days,
      awaitingQc,
      awaitingQcRecheck,
      openExceptionsPending: pending,
      openExceptionsApproved: approved,
      assignedByJeweler: toLoad(assigned),
      inProgressByJeweler: toLoad(inProgress),
    };
  }
}
