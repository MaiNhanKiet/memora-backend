import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { CLAIM_LIMITS, CLAIM_WISHES, type ClaimWish } from '@app/contracts';
import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';
import { OpenDepositBodyDto } from '../../../ordering/payments/dto/order-payment.dto';

const { NOTE_LENGTH, PICTURES, PICTURES_AT_ONCE, TEXT_LENGTH } = CLAIM_LIMITS;

export const Trim = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

export class ClaimParamDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  claimId!: string;
}

/** The pictures of a step. */
export class ClaimPicturesBodyDto {
  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    nullable: true,
    maxItems: PICTURES_AT_ONCE,
    description: `Private images the sender uploaded. A claim holds at most ${PICTURES}.`,
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(PICTURES_AT_ONCE)
  @IsUUID(undefined, { each: true })
  evidenceAssetIds?: string[] | null;
}

export class CreateClaimBodyDto extends ClaimPicturesBodyDto {
  @ApiProperty({ format: 'uuid', description: 'From `GET /claims/rings`' })
  @IsUUID()
  ringItemId!: string;

  @ApiProperty({
    enum: CLAIM_WISHES,
    description: 'What the customer asks for. The store decides what is done.',
  })
  @IsIn(CLAIM_WISHES)
  requestedType!: ClaimWish;

  @ApiProperty({
    maxLength: TEXT_LENGTH,
    example: 'Viên đá chính bị lỏng sau hai tháng đeo',
  })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(TEXT_LENGTH)
  description!: string;
}

export class ListOwnClaimsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    type: Boolean,
    description: 'True: not over yet. False: only those that are over.',
  })
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsOptional()
  @IsBoolean()
  open?: boolean;
}

export class SendClaimInfoBodyDto extends ClaimPicturesBodyDto {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: TEXT_LENGTH,
    description: 'Needed when no picture is sent',
  })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(TEXT_LENGTH)
  text?: string | null;
}

export class ClaimAnswerBodyDto {
  @ApiProperty()
  @IsBoolean()
  accepted!: boolean;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    example: 350000,
    minimum: 0,
    description:
      'Needed for a yes: `proposal.amountVnd` as it was shown, also when it is 0',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(Number.MAX_SAFE_INTEGER)
  expectedAmountVnd?: number | null;
}

export class AnswerOwnProposalBodyDto extends ClaimAnswerBodyDto {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: NOTE_LENGTH,
    description: 'Why not, for the store',
  })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(NOTE_LENGTH)
  reason?: string | null;
}

/** Where PayOS sends the customer after the fee. */
export class PayClaimFeeBodyDto extends OpenDepositBodyDto {}

export class CancelClaimBodyDto {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: NOTE_LENGTH,
  })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(NOTE_LENGTH)
  reason?: string | null;
}
