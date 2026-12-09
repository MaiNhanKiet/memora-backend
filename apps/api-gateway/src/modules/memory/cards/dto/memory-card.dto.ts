import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { MemoryCardTemplateDto } from '../../templates/dto/memory-template.dto';

export class ListMyCardsQueryDto {
  @ApiPropertyOptional({
    description: 'Số trang (bắt đầu từ 1)',
    default: 1,
    minimum: 1,
    example: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({
    description: 'Số lượng phần tử mỗi trang',
    default: 20,
    minimum: 1,
    maximum: 100,
    example: 20,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @ApiPropertyOptional({
    description:
      'true: kèm cả thẻ người khác chia sẻ đã gắn vào tài khoản (accessRole = SHARED). Mặc định false: chỉ thẻ mình sở hữu.',
    default: false,
    example: true,
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  includeShared?: boolean;
}

export class ActivateCardDto {
  @ApiPropertyOptional({
    description: 'Mã PIN bảo mật khởi tạo (4 đến 6 chữ số)',
    example: '1234',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4,6}$/, { message: 'Mã PIN phải gồm từ 4 đến 6 chữ số' })
  initialPin?: string;
}

export class SetupPinDto {
  @ApiProperty({
    description: 'Mã PIN mới cần thiết lập (4 đến 6 chữ số)',
    example: '123456',
  })
  @IsNotEmpty({ message: 'Mã PIN không được để trống' })
  @IsString()
  @Matches(/^\d{4,6}$/, { message: 'Mã PIN phải gồm từ 4 đến 6 chữ số' })
  pin!: string;
}

export class ChangePinDto {
  @ApiProperty({
    description: 'Mã PIN hiện tại',
    example: '123456',
  })
  @IsNotEmpty({ message: 'Mã PIN hiện tại không được để trống' })
  @IsString()
  @Matches(/^\d{4,6}$/, { message: 'Mã PIN phải gồm từ 4 đến 6 chữ số' })
  currentPin!: string;

  @ApiProperty({
    description: 'Mã PIN mới (4 đến 6 chữ số)',
    example: '654321',
  })
  @IsNotEmpty({ message: 'Mã PIN mới không được để trống' })
  @IsString()
  @Matches(/^\d{4,6}$/, { message: 'Mã PIN mới phải gồm từ 4 đến 6 chữ số' })
  newPin!: string;
}

export class ResetPinDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  challengeId!: string;

  @ApiProperty({ description: 'Mã xác minh 6 chữ số gửi qua email' })
  @Matches(/^\d{6}$/)
  otp!: string;

  @ApiProperty({
    description: 'Mã PIN mới sau khi đặt lại (4 đến 6 chữ số)',
    example: '987654',
  })
  @IsNotEmpty({ message: 'Mã PIN mới không được để trống' })
  @IsString()
  @Matches(/^\d{4,6}$/, { message: 'Mã PIN mới phải gồm từ 4 đến 6 chữ số' })
  newPin!: string;
}

export class MemoryPinResetChallengeDto {
  @ApiProperty({ format: 'uuid' })
  challengeId!: string;

  @ApiProperty()
  expiresInSeconds!: number;

  @ApiProperty()
  retryAfterSeconds!: number;

  @ApiProperty()
  maskedEmail!: string;
}

export class PinActionResponseDto {
  @ApiProperty({ description: 'Trạng thái thành công', example: true })
  success!: boolean;

  @ApiProperty({
    description: 'Thông điệp kết quả',
    example: 'Thao tác thành công',
  })
  message!: string;

  @ApiProperty({ description: 'Thời điểm cập nhật' })
  updatedAt!: string;
}

export class MemoryCardSummaryDto {
  @ApiProperty({ description: 'ID của Memory Card (UUID v4)' })
  id!: string;

  @ApiProperty({ description: 'ID của sản phẩm nhẫn (ring_item_id)' })
  ringItemId!: string;

  @ApiProperty({ description: 'Email của chủ sở hữu' })
  ownerEmail!: string;

  @ApiProperty({
    description:
      'Trạng thái thẻ (PENDING, ACTIVE, DISABLED, DELETED, ERASED). ERASED: nội dung đã xoá theo yêu cầu quyền dữ liệu, không nhập lại được.',
    example: 'ACTIVE',
  })
  status!: string;

  @ApiProperty({ description: 'Thẻ đã được cài mã PIN chưa' })
  hasPin!: boolean;

  @ApiProperty({ description: 'Thẻ có đang bị khóa do nhập sai PIN không' })
  isLocked!: boolean;

  @ApiPropertyOptional({ description: 'Thời điểm hết hạn khóa PIN' })
  lockedUntil?: string;

  @ApiPropertyOptional({ description: 'Thời điểm kích hoạt thẻ' })
  activatedAt?: string;

  @ApiProperty({ description: 'Thời điểm tạo thẻ' })
  createdAt!: string;

  @ApiProperty({ description: 'Thời điểm cập nhật thẻ' })
  updatedAt!: string;

  @ApiPropertyOptional({
    enum: ['OWNER', 'SHARED'],
    description:
      'OWNER: thẻ của mình. SHARED: thẻ được chia sẻ, đã gắn vào tài khoản (ownerEmail và ownerCustomerIdentityId để trống).',
  })
  accessRole?: 'OWNER' | 'SHARED';

  @ApiProperty({
    type: MemoryCardTemplateDto,
    nullable: true,
    description:
      'Template the owner chose (live: Admin edits show at once; still returned when INACTIVE). null: default look.',
  })
  template!: MemoryCardTemplateDto | null;
}

export class ListMyCardsResponseDto {
  @ApiProperty({ type: [MemoryCardSummaryDto] })
  items!: MemoryCardSummaryDto[];

  @ApiProperty({ description: 'Tổng số thẻ' })
  total!: number;

  @ApiProperty({ description: 'Trang hiện tại' })
  page!: number;

  @ApiProperty({ description: 'Số lượng mỗi trang' })
  limit!: number;
}

export class ArTargetDto {
  @ApiProperty({
    description:
      'URL ký sẵn của target.png (ảnh tham chiếu thang xám để quét AR)',
  })
  imageUrl!: string;

  @ApiProperty({
    description: 'URL ký sẵn của target.json (manifest MEMORA_AR_TARGET_v1)',
  })
  manifestUrl!: string;

  @ApiProperty({ description: 'Thời điểm hết hạn của các URL ký (ISO 8601)' })
  expiresAt!: string;
}

export class MemoryCardDetailDto extends OmitType(MemoryCardSummaryDto, [
  'accessRole',
] as const) {
  @ApiProperty({ description: 'Số lần nhập sai mã PIN hiện tại' })
  pinFailedAttempts!: number;

  @ApiPropertyOptional({ description: 'Key ảnh AR Target gắn với nhẫn' })
  arTargetAssetKey?: string;

  @ApiPropertyOptional({
    type: ArTargetDto,
    description:
      'URL ký (hết hạn sau khoảng 15 phút) để tải AR target của nhẫn. Vắng mặt khi nhẫn chưa có AR target hoặc khi không ký được URL.',
  })
  arTarget?: ArTargetDto;

  @ApiProperty({ description: 'Người gọi có phải chủ sở hữu thẻ không' })
  isOwner!: boolean;

  @ApiPropertyOptional({
    enum: ['WAITING_HANDOVER', 'ACTIVATING', 'ACTIVE', 'FAILED'],
    description:
      'WAITING_HANDOVER: sale handover is pending. ACTIVATING: automatic activation is queued or will retry. ACTIVE: the card is active. FAILED: automatic activation ended with a terminal failure. Omitted when the activation outcome is unknown.',
  })
  activationState?: string;
}
