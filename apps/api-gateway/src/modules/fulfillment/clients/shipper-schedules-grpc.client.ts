import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  DELIVERY_REASONS,
  FULFILLMENT_PACKAGE,
  SETTING_REASONS,
  SHIPPER_SCHEDULE_SERVICE_NAME,
  WORK_ORDER_REASONS,
  type ShipperSchedule,
  type ShipperScheduleListRequest,
  type ShipperScheduleListResponse,
  type ShipperScheduleServiceClient,
  type SpecialDayRemoveRequest,
  type SpecialDaySetRequest,
  type WeeklyScheduleSetRequest,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const SHIPPER_SCHEDULES_GRPC_CLIENT = 'SHIPPER_SCHEDULES_GRPC_CLIENT';

/** A change plans every booked day again, after asking settings, IAM and OSRM. */
const PLANNING_TIMEOUT_MS = 15_000;

export function shipperSchedulesGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: SHIPPER_SCHEDULES_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.commerceGrpcUrl',
    protoPackage: FULFILLMENT_PACKAGE,
    protoFile: 'fulfillment/v1/shipper-schedule.proto',
    optional: true,
  });
}

/** When the shippers work. */
@Injectable()
export class ShipperSchedulesGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private schedules!: ShipperScheduleServiceClient;

  constructor(
    @Inject(SHIPPER_SCHEDULES_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.commerceInternalGrpcSecret', {
      optional: true,
      outageReasons: [
        DELIVERY_REASONS.ROUTE_UNAVAILABLE,
        SETTING_REASONS.UNAVAILABLE,
        WORK_ORDER_REASONS.STAFF_UNAVAILABLE,
      ],
    });
  }

  onModuleInit(): void {
    this.schedules = this.grpcClient.getService(SHIPPER_SCHEDULE_SERVICE_NAME);
  }

  list(
    request: ShipperScheduleListRequest,
  ): Promise<ShipperScheduleListResponse> {
    return this.unary((metadata) =>
      this.schedules.listShipperSchedules(request, metadata),
    );
  }

  setWeekly(request: WeeklyScheduleSetRequest): Promise<ShipperSchedule> {
    return this.unary(
      (metadata) => this.schedules.setWeeklySchedule(request, metadata),
      PLANNING_TIMEOUT_MS,
    );
  }

  setSpecialDay(request: SpecialDaySetRequest): Promise<ShipperSchedule> {
    return this.unary(
      (metadata) => this.schedules.setSpecialDay(request, metadata),
      PLANNING_TIMEOUT_MS,
    );
  }

  removeSpecialDay(request: SpecialDayRemoveRequest): Promise<ShipperSchedule> {
    return this.unary(
      (metadata) => this.schedules.removeSpecialDay(request, metadata),
      PLANNING_TIMEOUT_MS,
    );
  }
}
