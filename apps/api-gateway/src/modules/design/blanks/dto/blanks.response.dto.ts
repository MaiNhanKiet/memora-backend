import { ApiProperty } from '@nestjs/swagger';
import {
  BLANK_FAILURES,
  BLANK_STAGES,
  BLANK_STATES,
  SHAPE_FIELDS,
  SHAPE_STATUSES,
  type BlankStage,
  type BlankState,
  type ShapeField,
  type ShapeStatus,
} from '@app/contracts';

export class ShapeLineDto {
  @ApiProperty({ enum: ['user', 'assistant'] })
  role!: 'user' | 'assistant';

  @ApiProperty({ example: 'Mình muốn nhẫn hình con cá koi' })
  content!: string;
}

export class ShapeOptionDto {
  @ApiProperty({ example: 'Ôm quanh thân nhẫn' })
  label!: string;

  @ApiProperty({ example: 'WRAP' })
  value!: string;
}

export class ShapeQuestionDto {
  @ApiProperty({ enum: SHAPE_FIELDS, example: 'placement' })
  field!: ShapeField;

  @ApiProperty({ example: 'Bạn muốn hình nằm ở đâu trên nhẫn?' })
  text!: string;

  @ApiProperty({
    type: [ShapeOptionDto],
    description: 'Empty: the customer answers in their own words',
  })
  options!: ShapeOptionDto[];
}

export class GenerationsLeftDto {
  @ApiProperty({
    example: 3,
    description: 'For this design, setting `ai_generation_design_limit`',
  })
  design!: number;

  @ApiProperty({
    example: 5,
    description: 'Today in Vietnam, setting `ai_generation_daily_limit`',
  })
  today!: number;
}

export class BlankVersionDto {
  @ApiProperty({ format: 'uuid' })
  glbAssetId!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Of ten minutes. Null: the file service did not answer; ask `GET /assets/:assetId/url`.',
  })
  url!: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export class ShapeTalkDto {
  @ApiProperty({
    enum: SHAPE_STATUSES,
    nullable: true,
    description:
      'Null: nothing was said yet. READY: a blank can be made from `meshyPrompt`.',
  })
  status!: ShapeStatus | null;

  @ApiProperty({
    type: [ShapeLineDto],
    description: 'The last 12 lines, oldest first',
  })
  history!: ShapeLineDto[];

  @ApiProperty({ type: String, nullable: true })
  reply!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Size, material, stones and engravings are chosen in other steps',
  })
  notice!: string | null;

  @ApiProperty({ type: [ShapeQuestionDto] })
  questions!: ShapeQuestionDto[];

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The shape in Vietnamese, only when READY',
  })
  summary!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'What the AI will be asked for, only when READY',
  })
  meshyPrompt!: string | null;

  @ApiProperty({ type: GenerationsLeftDto })
  generationsLeft!: GenerationsLeftDto;

  @ApiProperty({ type: [BlankVersionDto], description: 'Oldest first' })
  versions!: BlankVersionDto[];
}

export class BlankFailureDto {
  @ApiProperty({ enum: Object.values(BLANK_FAILURES) })
  code!: string;

  @ApiProperty({
    example: 'AI chưa tạo được phôi này, lượt tạo đã được hoàn lại',
  })
  message!: string;
}

export class BlankGenerationDto {
  @ApiProperty({ enum: BLANK_STATES })
  state!: BlankState;

  @ApiProperty({
    enum: BLANK_STAGES,
    description: 'IMAGE: a picture. VIEWS: three sides of it. MODEL: the 3D.',
  })
  stage!: BlankStage;

  @ApiProperty({
    example: 35,
    minimum: 0,
    maximum: 100,
    description: 'Of all three stages',
  })
  percent!: number;

  @ApiProperty({
    type: BlankFailureDto,
    nullable: true,
    description: 'Only when FAILED',
  })
  error!: BlankFailureDto | null;
}
