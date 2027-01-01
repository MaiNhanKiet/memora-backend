import { Module } from '@nestjs/common';
import { DrivingTimes } from './driving-times';
import { Osrm } from './osrm';

@Module({
  providers: [Osrm, DrivingTimes],
  exports: [Osrm, DrivingTimes],
})
export class RoadsModule {}
