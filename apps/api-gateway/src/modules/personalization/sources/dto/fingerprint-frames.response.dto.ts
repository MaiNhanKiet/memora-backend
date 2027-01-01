import { ApiProperty } from '@nestjs/swagger';
import { FINGERPRINT_SHAPES } from '@app/contracts';

export class FingerprintFrameResponseDto {
  @ApiProperty({ enum: FINGERPRINT_SHAPES })
  code!: string;

  @ApiProperty({ example: 'Natural' })
  name!: string;

  @ApiProperty()
  description!: string;

  @ApiProperty({ description: 'Small preview image as an SVG document.' })
  sampleSvg!: string;
}

export class FingerprintFramesResponseDto {
  @ApiProperty({ enum: FINGERPRINT_SHAPES, example: 'NATURAL' })
  defaultShape!: string;

  @ApiProperty({ type: [FingerprintFrameResponseDto] })
  shapes!: FingerprintFrameResponseDto[];
}
