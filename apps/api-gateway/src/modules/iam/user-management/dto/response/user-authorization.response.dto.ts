import { ApiProperty } from '@nestjs/swagger';
import { ACCOUNT_TYPES, type AccountType } from '@app/contracts';

export class UserRoleSummaryDto {
  @ApiProperty({ example: 'MANAGER' })
  code!: string;

  @ApiProperty()
  name!: string;
}

export class UserAuthorizationResponseDto {
  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty()
  status!: string;

  /** Always sent by IAM; optional in the contract type only. */
  @ApiProperty({ enum: ACCOUNT_TYPES })
  accountType?: AccountType;

  @ApiProperty({ type: [String] })
  roleCodes!: string[];

  @ApiProperty({ type: [UserRoleSummaryDto] })
  roles?: UserRoleSummaryDto[];

  @ApiProperty({ type: [String] })
  permissionCodes!: string[];
}
