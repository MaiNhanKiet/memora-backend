import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

export class SetPickupAppointmentDto {
  @ApiProperty({ type: String, nullable: true, format: 'uuid' })
  @ValidateIf((_dto: SetPickupAppointmentDto, value: unknown) => value !== null)
  @IsUUID()
  expectedAppointmentId!: string | null;

  @ApiProperty({ example: '2026-12-06' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date!: string;
}
export class SetManagedPickupAppointmentDto extends SetPickupAppointmentDto {
  @ApiProperty({ minLength: 1, maxLength: 1000 })
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  reason!: string;
}
export class PickupAppointmentDto {
  @ApiProperty({ format: 'uuid' })
  appointmentId!: string;
  @ApiProperty({ example: '2026-12-06' })
  date!: string;
  @ApiProperty()
  status!: string;
}
