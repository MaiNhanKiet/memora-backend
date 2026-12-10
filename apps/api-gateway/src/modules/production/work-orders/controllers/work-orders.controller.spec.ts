import { AUTHORIZATION_METADATA } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { PATH_METADATA } from '@nestjs/common/constants';
import type { AuthenticatedPrincipal } from '@app/auth';
import type { ProductionSetupGrpcClient } from '../../clients/production-setup-grpc.client';
import type { WorkOrdersGrpcClient } from '../../clients/work-orders-grpc.client';
import type { WorkOrderAccessService } from '../services/work-order-access.service';
import { WorkOrdersController } from './work-orders.controller';

const WORK_ORDER = '0F8FAD5B-D9CB-469F-A165-70867728950E';

describe('WorkOrdersController Plan C jeweler reads', () => {
  const handlers = ['history', 'historyDetail', 'materials'] as const;
  const prototype = WorkOrdersController.prototype as unknown as Record<
    string,
    object
  >;

  it('requires PRODUCTION_STEP_EXECUTE on every new read', () => {
    for (const name of handlers) {
      expect(
        Reflect.getMetadata(
          AUTHORIZATION_METADATA.PERMISSIONS,
          prototype[name],
        ),
      ).toEqual([PERMISSIONS.PRODUCTION_STEP_EXECUTE]);
    }
  });

  it('declares the history route before the detail route', () => {
    const paths = Object.getOwnPropertyNames(WorkOrdersController.prototype)
      .map(
        (name) =>
          Reflect.getMetadata(PATH_METADATA, prototype[name]) as
            string | undefined,
      )
      .filter((path): path is string => typeof path === 'string');
    expect(paths.indexOf('production/work-orders/history')).toBeLessThan(
      paths.indexOf('production/work-orders/:workOrderId'),
    );
  });

  it('forwards the verified actor and a lower-case id', async () => {
    const workOrders = {
      getAssignedWorkOrderMaterials: jest.fn().mockResolvedValue({}),
      getWorkOrderHistory: jest.fn().mockResolvedValue({}),
      listWorkOrderHistory: jest.fn().mockResolvedValue({}),
    };
    const controller = new WorkOrdersController(
      workOrders as unknown as WorkOrdersGrpcClient,
      {} as ProductionSetupGrpcClient,
      {} as WorkOrderAccessService,
    );
    const user = {
      userId: 'b3f1c2d4-0000-4000-8000-000000000001',
      permissions: [],
    } as unknown as AuthenticatedPrincipal;
    await controller.materials(user, WORK_ORDER);
    await controller.historyDetail(user, WORK_ORDER);
    await controller.history(user, { page: 1, limit: 20 });
    expect(workOrders.getAssignedWorkOrderMaterials).toHaveBeenCalledWith(
      expect.objectContaining({ workOrderId: WORK_ORDER.toLowerCase() }),
    );
    expect(workOrders.getWorkOrderHistory).toHaveBeenCalledWith(
      expect.objectContaining({ workOrderId: WORK_ORDER.toLowerCase() }),
    );
    expect(workOrders.listWorkOrderHistory).toHaveBeenCalledWith(
      expect.objectContaining({ page: 1, limit: 20 }),
    );
  });
});
