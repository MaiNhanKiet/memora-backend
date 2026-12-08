import type { ProductionPackageDetail } from '@app/contracts';

export type ProductionPackageResponse = Omit<
  ProductionPackageDetail,
  'laserProcessSnapshotJson' | 'placementSnapshotJson'
> & {
  laserProcessSnapshot: Record<string, unknown> | null;
  placementSnapshot: Record<string, unknown> | null;
};

function parseObject(json: string | undefined): Record<string, unknown> | null {
  if (!json) return null;
  try {
    const value: unknown = JSON.parse(json);
    return value !== null && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export function toProductionPackageResponse(
  detail: ProductionPackageDetail,
): ProductionPackageResponse {
  const { laserProcessSnapshotJson, placementSnapshotJson, ...rest } = detail;
  return {
    ...rest,
    laserProcessSnapshot: parseObject(laserProcessSnapshotJson),
    placementSnapshot: parseObject(placementSnapshotJson),
    workOrders: detail.workOrders ?? [],
  };
}
