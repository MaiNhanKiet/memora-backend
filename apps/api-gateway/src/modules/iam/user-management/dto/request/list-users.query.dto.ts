import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  ACCOUNT_TYPES,
  SYSTEM_ROLE_CODES,
  USER_STATUSES,
  type AccountType,
  type SystemRoleCode,
  type UserStatus,
} from '@app/contracts';
import { PaginationQueryDto } from '../../../../../common/dto/pagination-query.dto';

function trimText({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

/** Query strings are text; anything but true and false is left for `IsBoolean` to refuse. */
function parseBoolean({ value }: { value: unknown }): unknown {
  return value === 'true' ? true : value === 'false' ? false : value;
}

export class ListUsersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: USER_STATUSES })
  @IsOptional()
  @IsIn(USER_STATUSES)
  status?: UserStatus;

  @ApiPropertyOptional({
    description:
      'Case-insensitive partial match on email, full name or phone (trimmed, 2-100 chars). 0912 also finds +84912.',
    minLength: 2,
    maxLength: 100,
    example: 'nguyen',
  })
  @IsOptional()
  @Transform(trimText)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ enum: ACCOUNT_TYPES })
  @IsOptional()
  @IsIn(ACCOUNT_TYPES)
  accountType?: AccountType;

  @ApiPropertyOptional({
    type: Boolean,
    description:
      'true: has a role other than CUSTOMER. false: has none. Omitted: everybody.',
  })
  @IsOptional()
  @Transform(parseBoolean)
  @IsBoolean()
  isStaff?: boolean;

  @ApiPropertyOptional({
    enum: SYSTEM_ROLE_CODES,
    description: 'Only users who hold this role.',
    example: 'JEWELER',
  })
  @IsOptional()
  @IsIn(SYSTEM_ROLE_CODES)
  roleCode?: SystemRoleCode;
}
