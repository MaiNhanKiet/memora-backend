import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class ApproveRecaptureRequestDto {
  @ApiProperty({
    description: 'Why the Manager lets the customer be captured again',
    maxLength: 500,
    example: 'Customer says the wrong finger was captured',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason!: string;
}
