import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  SHIPPER_SCHEDULE_SERVICE_NAME,
  type ShipperSchedule,
  type ShipperScheduleListRequest,
  type ShipperScheduleListResponse,
  type ShipperScheduleServiceHandler,
  type SpecialDayRemoveRequest,
  type SpecialDaySetRequest,
  type WeeklyScheduleSetRequest,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { ShipperSchedulesUseCases } from '../application/shipper-schedules.use-cases';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class ShipperScheduleGrpcController implements ShipperScheduleServiceHandler {
  constructor(private readonly schedules: ShipperSchedulesUseCases) {}

  @GrpcMethod(SHIPPER_SCHEDULE_SERVICE_NAME, 'ListShipperSchedules')
  listShipperSchedules(
    request: ShipperScheduleListRequest,
  ): Promise<ShipperScheduleListResponse> {
    return this.schedules.list(request);
  }

  @GrpcMethod(SHIPPER_SCHEDULE_SERVICE_NAME, 'SetWeeklySchedule')
  setWeeklySchedule(
    request: WeeklyScheduleSetRequest,
  ): Promise<ShipperSchedule> {
    return this.schedules.setWeekly(request);
  }

  @GrpcMethod(SHIPPER_SCHEDULE_SERVICE_NAME, 'SetSpecialDay')
  setSpecialDay(request: SpecialDaySetRequest): Promise<ShipperSchedule> {
    return this.schedules.setSpecialDay(request);
  }

  @GrpcMethod(SHIPPER_SCHEDULE_SERVICE_NAME, 'RemoveSpecialDay')
  removeSpecialDay(request: SpecialDayRemoveRequest): Promise<ShipperSchedule> {
    return this.schedules.removeSpecialDay(request);
  }
}
