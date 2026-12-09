import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsDateString, IsOptional, IsString } from 'class-validator';

/**
 * glbAssetKey is no longer accepted here (CAT-GLB01, breaking): the request is rejected with 400
 * "property glbAssetKey should not exist". Change the GLB through POST .../glb/uploads,
 * POST .../glb and POST .../glb/pending/apply.
 */

export class UpdateTemplateBodyDto {
  @ApiPropertyOptional({
    description:
      'Optional guard: the `updatedAt` of the template as the client last read it (GET /admin/catalog/templates/{templateId} or the previous PATCH response). If another editor changed it since, nothing is updated and the response is 409 with message TEMPLATE_CHANGED:<currentUpdatedAt>. Omitted: current behaviour.',
    example: '2026-12-08T08:00:00.000Z',
  })
  @IsOptional()
  @IsDateString()
  expectedUpdatedAt?: string;

  @ApiPropertyOptional({
    description: 'Ring template display name',
    example: 'Solitaire Classic Ring 2026',
  })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({
    description: 'Detailed description',
    example: 'Updated classic 4-prong solitaire description',
  })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({
    description: 'Stone layout pattern',
    example: 'SOLITAIRE',
  })
  @IsOptional()
  @IsString()
  stoneLayout?: string;

  @ApiPropertyOptional({
    description: 'Supported personalization packages',
    example: ['NONE', 'FINGERPRINT'],
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  designSupportedPersonalizationPackages?: string[];

  @ApiPropertyOptional({
    description: 'Target gender',
    example: 'WOMEN',
  })
  @IsOptional()
  @IsString()
  gender?: string;
}
