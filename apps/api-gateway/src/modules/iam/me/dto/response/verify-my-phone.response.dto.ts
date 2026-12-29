import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  PHONE_VERIFICATION_STATUS,
  type PhoneVerificationStatus,
} from '@app/contracts';
import { PublicUserResponseDto } from '../../../auth/dto/response/public-user.response.dto';

export class GuestDataSummaryDto {
  @ApiProperty()
  orderCount!: number;

  @ApiProperty()
  designCount!: number;

  @ApiProperty({ description: 'After-sales claims' })
  claimCount!: number;
}

export class VerifyMyPhoneResponseDto {
  @ApiProperty({
    enum: Object.values(PHONE_VERIFICATION_STATUS),
    description:
      'CONSENT_REQUIRED: a guest profile owns this phone and nothing changed. Ask the customer, then send the same token with mergeGuestData true.',
  })
  status!: PhoneVerificationStatus;

  @ApiProperty({ example: '+84912345678' })
  phone!: string;

  @ApiPropertyOptional({ description: 'VERIFIED only' })
  mergedGuestData?: boolean;

  @ApiPropertyOptional({
    type: GuestDataSummaryDto,
    description: 'CONSENT_REQUIRED only: what the guest profile owns',
  })
  guestData?: GuestDataSummaryDto;

  @ApiPropertyOptional({
    type: PublicUserResponseDto,
    description: 'VERIFIED only',
  })
  user?: PublicUserResponseDto;
}
