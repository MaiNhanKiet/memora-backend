import { ApiProperty } from '@nestjs/swagger';
import { IsHash, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { CATALOG_CODE_PATTERN, CATALOG_LIMITS } from '@app/contracts';

/** The path of one engraving. */
export class RingEngravingParamsDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  orderId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  ringItemId!: string;

  @ApiProperty({ example: 'INNER_PRINT' })
  @IsString()
  @MaxLength(CATALOG_LIMITS.CODE_LENGTH)
  @Matches(CATALOG_CODE_PATTERN)
  zoneCode!: string;
}

export class UseRingEngravingSourceBodyDto {
  @ApiProperty({
    format: 'uuid',
    description: 'A FINGERPRINT of `GET /engraving-sources`',
  })
  @IsUUID()
  sourceId!: string;
}

export class ConfirmRingEngravingsBodyDto {
  @ApiProperty({
    description:
      '`engravingToken` of the engravings the customer is looking at',
    example: '9f2c…',
  })
  @IsHash('sha256')
  engravingToken!: string;
}
