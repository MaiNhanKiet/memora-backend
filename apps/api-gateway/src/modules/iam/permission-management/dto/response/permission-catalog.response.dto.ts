import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class PermissionCatalogItemResponseDto {
  @ApiProperty({ example: 'order.read' })
  code!: string;

  @ApiPropertyOptional()
  description?: string;
}
