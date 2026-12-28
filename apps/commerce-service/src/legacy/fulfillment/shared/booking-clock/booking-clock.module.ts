import { Module } from '@nestjs/common';
import { BookingClockRecorder } from './infrastructure/booking-clock.recorder';

/** B11: the clock transition recorder shared by the booking, delivery and handover repositories. */
@Module({
  providers: [BookingClockRecorder],
  exports: [BookingClockRecorder],
})
export class BookingClockModule {}
