import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

export const DESIGN_SHARE_PURPOSES = ['PREVIEW_LINK', 'DESIGN_CODE'] as const;
export type DesignSharePurpose = (typeof DESIGN_SHARE_PURPOSES)[number];

export class DesignSharePurposeQueryDto {
  @ApiPropertyOptional({ enum: DESIGN_SHARE_PURPOSES, default: 'PREVIEW_LINK' })
  @IsOptional()
  @IsIn(DESIGN_SHARE_PURPOSES)
  purpose?: DesignSharePurpose;
}

export class CreateDesignShareLinkBodyDto extends DesignSharePurposeQueryDto {
  @ApiPropertyOptional({
    description: 'Lifetime of the link in days (1-30, default: 7)',
    example: 7,
    minimum: 1,
    maximum: 30,
    default: 7,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(30)
  expiresInDays?: number;
}
