import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Max, Min } from 'class-validator';
import { CAPTURE_MAX_ATTEMPTS } from '@app/contracts';
import { IsSourceName } from '../../engraving-sources/dto/engraving-sources.dto';

export class CompleteCaptureSessionRequestDto {
  @ApiProperty({
    description:
      'The PENDING_REVIEW attempt the staff accepts after they looked at its image',
    example: 1,
    minimum: 1,
    maximum: CAPTURE_MAX_ATTEMPTS,
  })
  @IsInt()
  @Min(1)
  @Max(CAPTURE_MAX_ATTEMPTS)
  attemptNo!: number;

  /** How the customer finds the print among their sources. */
  @IsSourceName()
  name!: string;
}
