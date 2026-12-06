import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsNotEmpty,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import {
  CLAIM_MAINTENANCE_ELIGIBILITY_REASONS,
  PURCHASED_MAINTENANCE_PLAN_STATUSES,
  type ClaimMaintenanceEligibilityReason,
  type PurchasedMaintenancePlanStatus,
} from '@app/contracts';
import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';

export class ListPurchasedMaintenancePlansDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsUUID()
  ringItemId?: string;

  @ApiPropertyOptional({ maxLength: 60, example: 'POLISHING_3Y' })
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  planCode?: string;

  @ApiPropertyOptional({ enum: PURCHASED_MAINTENANCE_PLAN_STATUSES })
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsIn(PURCHASED_MAINTENANCE_PLAN_STATUSES)
  status?: PurchasedMaintenancePlanStatus;
}

export class EnsurePurchasedMaintenancePlanDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  ringItemId!: string;
}

export class MaintenanceEligibilityQueryDto {
  @ApiPropertyOptional({ maxLength: 80, example: 'STANDARD_POLISHING' })
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  serviceCode?: string;
}

export class PurchasedMaintenancePlanDto {
  @ApiProperty({ format: 'uuid' })
  maintenancePlanId!: string;

  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty()
  planCode!: string;

  @ApiProperty()
  planName!: string;

  @ApiProperty()
  policyVersion!: string;

  @ApiProperty({ enum: PURCHASED_MAINTENANCE_PLAN_STATUSES })
  status!: PurchasedMaintenancePlanStatus;

  @ApiPropertyOptional({ format: 'date-time' })
  startsAt?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  endsAt?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  activatedAt?: string;
}

export class MaintenanceEligibilityDto {
  @ApiProperty({ format: 'uuid' })
  claimId!: string;

  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty()
  eligible!: boolean;

  @ApiProperty({ enum: CLAIM_MAINTENANCE_ELIGIBILITY_REASONS })
  reason!: ClaimMaintenanceEligibilityReason;

  @ApiPropertyOptional({ type: PurchasedMaintenancePlanDto })
  plan?: PurchasedMaintenancePlanDto;

  @ApiProperty({ type: [String] })
  coveredServices!: string[];

  @ApiProperty({ type: [String] })
  excludedServices!: string[];

  @ApiPropertyOptional({ format: 'date-time' })
  periodStartsAt?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  periodEndsAt?: string;

  @ApiProperty()
  maxBenefits!: number;

  @ApiProperty()
  used!: number;

  @ApiProperty()
  reserved!: number;

  @ApiProperty()
  remaining!: number;
}
