export const PRODUCTION_INSIGHTS_REPOSITORY = Symbol(
  'PRODUCTION_INSIGHTS_REPOSITORY',
);

type Numeric = { toString(): string };

export interface ProductionPackageRecord {
  id: string;
  package_no: string;
  ring_item_id: string;
  design_lock_id: string;
  ring_item_version_id: string;
  template_variant_id: string;
  laser_process_profile_id: string | null;
  effective_wall_thickness_mm: Numeric | null;
  max_safe_engraving_depth_mm: Numeric | null;
  expected_engraving_depth_mm: Numeric | null;
  depth_tolerance_mm: Numeric | null;
  laser_process_snapshot_json: unknown;
  placement_snapshot_json: unknown;
  package_version: number;
  status: string;
  has_laser_svg: boolean;
  has_laser_dxf: boolean;
  mapping_version: string | null;
  file_checksum: string;
  generated_by_user_id: string | null;
  generated_at: Date;
  supersedes_package_id: string | null;
  created_at: Date;
  work_orders: { id: string; work_order_no: string; status: string }[];
}

export interface DashboardWindow {
  todayStart: Date;
  last7DaysStart: Date;
}

export interface DashboardAggregates {
  workOrdersByStatus: { status: string; count: number }[];
  completedToday: number;
  completedLast7Days: number;
  awaitingQc: number;
  awaitingQcRecheck: number;
  openExceptionsPending: number;
  openExceptionsApproved: number;
  assignedByJeweler: { jewelerId: string; count: number }[];
  inProgressByJeweler: { jewelerId: string; count: number }[];
}

export interface ProductionInsightsRepository {
  /** Never selects asset keys; only reports whether they exist. */
  findPackage(packageId: string): Promise<ProductionPackageRecord | null>;
  dashboard(window: DashboardWindow): Promise<DashboardAggregates>;
}
