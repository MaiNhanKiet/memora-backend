import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PickupAppointmentDto } from '../../../fulfillment/appointments/dto/pickup-appointment.dto';
export class PickupFollowUpDto {
  @ApiProperty({ format: 'uuid' }) orderId!: string;
  @ApiProperty({
    enum: [
      'AWAITING_DATE',
      'SCHEDULED',
      'MISSED_APPOINTMENT',
      'NEEDS_DATE_CONTACT',
      'MANAGER_REVIEW',
    ],
  })
  status!: string;
  @ApiPropertyOptional({ type: PickupAppointmentDto })
  appointment?: PickupAppointmentDto;
  @ApiPropertyOptional({ format: 'date-time' }) readyEmailSentAt?: string;
}
