import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class SuggestDeliveryAddressesQueryDto {
  @ApiProperty({ minLength: 3, maxLength: 200, example: '12 Nguyen Hue' })
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  text!: string;

  @ApiPropertyOptional({
    description: 'Ward code from GET /delivery-areas/wards',
    example: '18700',
  })
  @IsOptional()
  @Matches(/^\d{1,20}$/)
  wardCode?: string;
}

export class DeliveryPlaceParamDto {
  @ApiProperty({
    description: 'refId from the suggestions endpoint, passed through as is',
    maxLength: 512,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(512)
  refId!: string;
}

export class ReverseDeliveryAddressQueryDto {
  @ApiProperty({ minimum: -90, maximum: 90, example: 10.8412 })
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude!: number;

  @ApiProperty({ minimum: -180, maximum: 180, example: 106.8099 })
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude!: number;
}

export class DeliveryWardDto {
  @ApiProperty({ example: '18700', description: 'VietMap ward id' })
  code!: string;
  @ApiProperty({ example: 'Chợ Quán' })
  name!: string;
  @ApiProperty({ example: 'Phường Chợ Quán' })
  nameWithType!: string;
  @ApiProperty({ example: 'phuong' })
  type!: string;
}

export class DeliveryWardsDto {
  @ApiProperty({ example: '12' })
  provinceCode!: string;
  @ApiProperty({ example: 'Thành phố Hồ Chí Minh' })
  province!: string;
  @ApiProperty({ example: '2026-12-06', description: 'Data version' })
  version!: string;
  @ApiProperty({ example: 'Administrative data provided by VietMap' })
  attribution!: string;
  @ApiProperty({ type: DeliveryWardDto, isArray: true })
  wards!: DeliveryWardDto[];
}

export class DeliveryAddressSuggestionDto {
  @ApiProperty() refId!: string;
  @ApiProperty() display!: string;
  @ApiProperty() name!: string;
  @ApiPropertyOptional() wardCode?: string;
  @ApiPropertyOptional() ward?: string;
  @ApiProperty({ example: '12' }) provinceCode!: string;
  @ApiProperty() province!: string;
  @ApiPropertyOptional({ description: 'Address before the 2025 merger' })
  oldDisplay?: string;
}

export class DeliveryAddressSuggestionsDto {
  @ApiProperty({ type: DeliveryAddressSuggestionDto, isArray: true })
  items!: DeliveryAddressSuggestionDto[];
}

const OUT_OF_AREA_REASONS = [
  'OFF_ROAD',
  'TOO_FAR',
  'OUTSIDE_PROVINCE',
  'ROUTING_UNAVAILABLE',
];

export class DeliveryPlaceDto {
  @ApiProperty() display!: string;
  @ApiPropertyOptional() houseNumber?: string;
  @ApiPropertyOptional() street?: string;
  @ApiPropertyOptional() wardCode?: string;
  @ApiPropertyOptional() ward?: string;
  @ApiProperty({ example: '12' }) provinceCode!: string;
  @ApiProperty() province!: string;
  @ApiProperty() latitude!: number;
  @ApiProperty() longitude!: number;
  @ApiProperty({
    description:
      'In Ho Chi Minh City, near a road and not too far away. An order is checked again when it is placed.',
  })
  inServiceArea!: boolean;
  @ApiPropertyOptional({ enum: OUT_OF_AREA_REASONS })
  outOfAreaReason?: string;
  @ApiPropertyOptional({
    description: 'Road distance from the Store; absent when it is unknown',
  })
  roadDistanceKm?: number;
  @ApiPropertyOptional() snapDistanceMeters?: number;
}

export class ReverseDeliveryAddressDto {
  @ApiProperty() display!: string;
  @ApiProperty() name!: string;
  @ApiPropertyOptional() wardCode?: string;
  @ApiPropertyOptional() ward?: string;
  @ApiProperty({ example: '12' }) provinceCode!: string;
  @ApiProperty() province!: string;
  @ApiPropertyOptional({ description: 'Address before the 2025 merger' })
  oldDisplay?: string;
  @ApiProperty({
    description:
      'In Ho Chi Minh City, near a road and not too far away. An order is checked again when it is placed.',
  })
  inServiceArea!: boolean;
  @ApiPropertyOptional({ enum: OUT_OF_AREA_REASONS })
  outOfAreaReason?: string;
  @ApiPropertyOptional() roadDistanceKm?: number;
  @ApiPropertyOptional() snapDistanceMeters?: number;
}
