import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsObject, IsOptional, IsString } from 'class-validator';

export class PayosWebhookBodyDto {
  @ApiPropertyOptional({ example: '00' })
  @IsOptional()
  @IsString()
  code?: string;

  @ApiPropertyOptional({ example: 'success' })
  @IsOptional()
  @IsString()
  desc?: string;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  success?: boolean;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    example: { orderCode: 1798478679785771, amount: 690000, code: '00' },
    description: 'What `signature` is about',
  })
  @IsOptional()
  @IsObject()
  data?: Record<string, unknown>;

  @ApiPropertyOptional({
    description: 'HMAC-SHA256 of `data` with the checksum key',
  })
  @IsOptional()
  @IsString()
  signature?: string;

  @ApiPropertyOptional({
    description: 'Only when PayOS tries the address of the webhook',
  })
  @IsOptional()
  @IsString()
  webhookUrl?: string;
}

export class PayosWebhookResponseDto {
  @ApiProperty({ example: true })
  success!: boolean;

  @ApiProperty({ example: 'Webhook processed successfully' })
  message!: string;
}
