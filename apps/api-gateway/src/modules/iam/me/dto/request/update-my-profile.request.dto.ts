import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsPhoneNumber,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class UpdateMyProfileRequestDto {
  @ApiPropertyOptional({ minLength: 1, maxLength: 150 })
  @Transform(trim)
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MinLength(1)
  @MaxLength(150)
  fullName?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '0912345678',
    maxLength: 30,
    description:
      'Contact data, never verified. null or an empty text removes it.',
  })
  @Transform(
    (params) => trim(params) || (params.value === undefined ? undefined : null),
  )
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(30)
  @IsPhoneNumber('VN')
  phone?: string | null;
}
