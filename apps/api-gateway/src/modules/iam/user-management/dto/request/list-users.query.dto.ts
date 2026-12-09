import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ADMIN_ACCOUNT_TYPES } from '@app/contracts';
import { PaginationQueryDto } from '../../../../../common/dto/pagination-query.dto';

const USER_STATUSES = ['ACTIVE', 'LOCKED', 'DISABLED'] as const;

function trimText({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class ListUsersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: USER_STATUSES })
  @IsOptional()
  @IsIn(USER_STATUSES)
  status?: (typeof USER_STATUSES)[number];

  @ApiPropertyOptional({
    description:
      'Case-insensitive partial match on email or full name (trimmed, 2-100 chars)',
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

  @ApiPropertyOptional({
    enum: ADMIN_ACCOUNT_TYPES,
    description:
      'Applied before counting and paging. STAFF: has an active staff role (any role other than CUSTOMER), also when the account is locked or also a customer. FORMER_STAFF: every staff role was revoked. CUSTOMER: never had a staff role.',
  })
  @IsOptional()
  @IsIn(ADMIN_ACCOUNT_TYPES)
  accountType?: (typeof ADMIN_ACCOUNT_TYPES)[number];
}
