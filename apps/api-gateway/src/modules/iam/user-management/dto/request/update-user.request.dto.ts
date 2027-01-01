import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

function trimText({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

/** Unlike `IsOptional`, a null is refused: neither field can be cleared. */
function IfSent() {
  return ValidateIf((_object, value: unknown) => value !== undefined);
}

export class UpdateUserRequestDto {
  @ApiPropertyOptional({ example: 'Nguyễn Văn An', maxLength: 150 })
  @IfSent()
  @Transform(trimText)
  @IsString()
  @MinLength(1)
  @MaxLength(150)
  fullName?: string;

  @ApiPropertyOptional({
    example: 'an.nguyen@example.com',
    maxLength: 255,
    description:
      'New sign-in email. Counts as verified, ends every session of the user.',
  })
  @IfSent()
  @Transform(trimText)
  @IsEmail()
  @MaxLength(255)
  email?: string;
}
