// gRPC contracts of the working days of the shippers, mirrors proto/fulfillment/v1/shipper-schedule.proto.
// The package name is FULFILLMENT_PACKAGE. `false` and an empty list are not on the wire.

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { VerifiedActor } from '../common/actor';

export const SHIPPER_SCHEDULE_SERVICE_NAME = 'ShipperScheduleService';

/** When a shipper works. ALL_DAY is a trip in both shifts. */
export const WORK_SHIFTS = ['MORNING', 'AFTERNOON', 'ALL_DAY', 'OFF'] as const;
export type WorkShift = (typeof WORK_SHIFTS)[number];

export const SHIPPER_SCHEDULE_LIMITS = {
  DAYS: 35,
  REASON_LENGTH: 500,
} as const;

export const SCHEDULE_REASONS = {
  /** 400 with details. */
  DATA_INVALID: 'SCHEDULE_DATA_INVALID',
  /** 404: not an active user with the role DELIVERY_STAFF. */
  SHIPPER_NOT_FOUND: 'SHIPPER_NOT_FOUND',
  /**
   * 409 with details, one for each day that would have too few shippers: `field` is the day,
   * `message` names the orders without a place.
   */
  BREAKS_BOOKINGS: 'SCHEDULE_BREAKS_BOOKINGS',
  /** 409: the shipper has a trip in a shift that would end. */
  HAS_TRIP: 'SCHEDULE_HAS_TRIP',
  /** 409: bookings changed all the time meanwhile. */
  TRY_AGAIN: 'SCHEDULE_TRY_AGAIN',
} as const;

export interface ShipperScheduleListRequest {
  actor: VerifiedActor;
  /** `YYYY-MM-DD`; absent: today. */
  from?: string;
  /** Absent: 7. */
  days?: number;
}

export interface WeekdayShift {
  /** 1 is Monday, 7 is Sunday. */
  weekday: number;
  shift: WorkShift;
}

export interface WeeklySchedule {
  effectiveFrom: string;
  days?: WeekdayShift[];
}

/** What a day really is. */
export interface ShipperDay {
  date: string;
  weekday: number;
  shift: WorkShift;
  /** The shift of this one day wins over the weekly schedule. */
  isSpecial?: boolean;
  reason?: string;
  /** The shop delivers nothing on this day, whoever works. */
  isHoliday?: boolean;
}

export interface ShipperSchedule {
  shipperUserId: string;
  fullName: string;
  /** In force on `from` and those to come, the earliest first. Empty: does not work. */
  weekly?: WeeklySchedule[];
  /** After a change: the week that starts with the changed day. */
  days?: ShipperDay[];
}

export interface ShipperScheduleListResponse {
  items?: ShipperSchedule[];
}

export interface WeeklyScheduleSetRequest {
  actor: VerifiedActor;
  shipperUserId: string;
  effectiveFrom: string;
  /** All seven. */
  days?: WeekdayShift[];
}

export interface SpecialDaySetRequest {
  actor: VerifiedActor;
  shipperUserId: string;
  date: string;
  shift: WorkShift;
  reason: string;
}

export interface SpecialDayRemoveRequest {
  actor: VerifiedActor;
  shipperUserId: string;
  date: string;
}

export interface ShipperScheduleServiceHandler {
  listShipperSchedules(
    request: ShipperScheduleListRequest,
  ): Promise<ShipperScheduleListResponse>;
  setWeeklySchedule(
    request: WeeklyScheduleSetRequest,
  ): Promise<ShipperSchedule>;
  setSpecialDay(request: SpecialDaySetRequest): Promise<ShipperSchedule>;
  removeSpecialDay(request: SpecialDayRemoveRequest): Promise<ShipperSchedule>;
}

export interface ShipperScheduleServiceClient {
  listShipperSchedules(
    request: ShipperScheduleListRequest,
    metadata?: Metadata,
  ): Observable<ShipperScheduleListResponse>;
  setWeeklySchedule(
    request: WeeklyScheduleSetRequest,
    metadata?: Metadata,
  ): Observable<ShipperSchedule>;
  setSpecialDay(
    request: SpecialDaySetRequest,
    metadata?: Metadata,
  ): Observable<ShipperSchedule>;
  removeSpecialDay(
    request: SpecialDayRemoveRequest,
    metadata?: Metadata,
  ): Observable<ShipperSchedule>;
}
