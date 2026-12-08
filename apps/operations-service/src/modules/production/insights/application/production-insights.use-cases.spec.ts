import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  ProductionInsightsUseCases,
  vietnamDayStart,
} from './production-insights.use-cases';
import type {
  DashboardAggregates,
  ProductionInsightsRepository,
  ProductionPackageRecord,
} from './production-insights.repository';

const ID = '8c1f6a52-3b0c-4a53-9d0a-0d1a2b3c4d5e';

const pkg = (): ProductionPackageRecord => ({
  id: ID,
  package_no: 'PKG-1',
  ring_item_id: ID,
  design_lock_id: ID,
  ring_item_version_id: ID,
  template_variant_id: ID,
  laser_process_profile_id: null,
  effective_wall_thickness_mm: '1.250',
  max_safe_engraving_depth_mm: null,
  expected_engraving_depth_mm: '0.100',
  depth_tolerance_mm: null,
  laser_process_snapshot_json: { power: 50 },
  placement_snapshot_json: null,
  package_version: 1,
  status: 'CURRENT',
  has_laser_svg: true,
  has_laser_dxf: false,
  mapping_version: null,
  file_checksum: 'abc',
  generated_by_user_id: null,
  generated_at: new Date('2026-12-01T00:00:00Z'),
  supersedes_package_id: null,
  created_at: new Date('2026-12-01T00:00:00Z'),
  work_orders: [{ id: ID, work_order_no: 'WO-1', status: 'PLANNED' }],
});

const empty: DashboardAggregates = {
  workOrdersByStatus: [],
  completedToday: 0,
  completedLast7Days: 0,
  awaitingQc: 0,
  awaitingQcRecheck: 0,
  openExceptionsPending: 0,
  openExceptionsApproved: 0,
  assignedByJeweler: [],
  inProgressByJeweler: [],
};

function setup() {
  const repo = {
    findPackage: jest.fn(),
    dashboard: jest.fn(() => Promise.resolve(empty)),
  } satisfies ProductionInsightsRepository;
  return { repo, useCases: new ProductionInsightsUseCases(repo) };
}

describe('ProductionInsightsUseCases.getPackage', () => {
  it('throws PRODUCTION_PACKAGE_NOT_FOUND', async () => {
    const { useCases, repo } = setup();
    repo.findPackage.mockResolvedValue(null);
    await expect(useCases.getPackage(ID)).rejects.toThrow(
      new NotFoundException('PRODUCTION_PACKAGE_NOT_FOUND'),
    );
  });

  it('rejects a malformed id', async () => {
    await expect(setup().useCases.getPackage('x')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('returns metadata only, never asset keys', async () => {
    const { useCases, repo } = setup();
    repo.findPackage.mockResolvedValue({
      ...pkg(),
      laser_svg_asset_key: 'secret/key.svg',
      laser_dxf_asset_key: 'secret/key.dxf',
    });
    const out = await useCases.getPackage(ID);
    expect(JSON.stringify(out)).not.toMatch(/secret|asset_key|AssetKey/);
    expect(out).toMatchObject({
      hasLaserSvg: true,
      hasLaserDxf: false,
      effectiveWallThicknessMm: 1.25,
      expectedEngravingDepthMm: 0.1,
      laserProcessSnapshotJson: '{"power":50}',
      workOrders: [{ workOrderId: ID, workOrderNo: 'WO-1', status: 'PLANNED' }],
    });
    expect(out.placementSnapshotJson).toBeUndefined();
    expect(out.maxSafeEngravingDepthMm).toBeUndefined();
  });
});

describe('ProductionInsightsUseCases.dashboard', () => {
  it('zero-fills all five statuses and merges jeweler load', async () => {
    const { useCases, repo } = setup();
    repo.dashboard.mockResolvedValue({
      ...empty,
      workOrdersByStatus: [{ status: 'IN_PROGRESS', count: 3 }],
      assignedByJeweler: [{ jewelerId: 'b', count: 2 }],
      inProgressByJeweler: [
        { jewelerId: 'a', count: 1 },
        { jewelerId: 'b', count: 4 },
      ],
    });
    const out = await useCases.dashboard(new Date('2026-12-09T05:00:00Z'));
    expect(out.workOrdersByStatus).toEqual([
      { status: 'PLANNED', count: 0 },
      { status: 'ASSIGNED', count: 0 },
      { status: 'IN_PROGRESS', count: 3 },
      { status: 'COMPLETED', count: 0 },
      { status: 'CANCELLED', count: 0 },
    ]);
    expect(out.jewelerLoad).toEqual([
      { jewelerId: 'a', assigned: 0, inProgress: 1 },
      { jewelerId: 'b', assigned: 2, inProgress: 4 },
    ]);
    expect(out.generatedAt).toBe('2026-12-09T05:00:00.000Z');
  });

  it('uses Vietnam (UTC+7) day boundaries', async () => {
    const { useCases, repo } = setup();
    // 2026-12-09T18:00Z is already 2026-12-10 01:00 in Vietnam.
    await useCases.dashboard(new Date('2026-12-09T18:00:00Z'));
    expect(repo.dashboard).toHaveBeenCalledWith({
      todayStart: new Date('2026-12-09T17:00:00Z'),
      last7DaysStart: new Date('2026-12-03T17:00:00Z'),
    });
    expect(vietnamDayStart(new Date('2026-12-09T16:59:59Z'))).toEqual(
      new Date('2026-12-08T17:00:00Z'),
    );
  });
});
