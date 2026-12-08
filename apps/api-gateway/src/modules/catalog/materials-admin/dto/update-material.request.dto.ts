import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDateString, IsNumber, IsOptional, IsString } from 'class-validator';

export class UpdateMaterialBodyDto {
  @ApiPropertyOptional({
    description:
      'Optional guard: the `updatedAt` of the material as the client last read it (GET /catalog/materials or the previous PATCH response). If another editor changed it since, nothing is updated and the response is 409 with message MATERIAL_CHANGED:<currentUpdatedAt>. Omitted: current behaviour.',
    example: '2026-12-07T08:00:00.000Z',
  })
  @IsOptional()
  @IsDateString()
  expectedUpdatedAt?: string;

  @ApiPropertyOptional({
    description: 'Material display name',
    example: 'Vàng trắng 18K Ý',
  })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ description: 'Material family', example: 'GOLD' })
  @IsOptional()
  @IsString()
  materialFamily?: string;

  @ApiPropertyOptional({ description: 'Purity percentage', example: 75.0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  purityPercent?: number;

  @ApiPropertyOptional({ description: 'Color description', example: 'WHITE' })
  @IsOptional()
  @IsString()
  color?: string;

  @ApiPropertyOptional({
    description: 'Material status (ACTIVE, INACTIVE)',
    example: 'ACTIVE',
  })
  @IsOptional()
  @IsString()
  status?: string;
}
