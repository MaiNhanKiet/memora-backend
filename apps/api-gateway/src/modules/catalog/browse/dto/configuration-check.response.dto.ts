import { ApiProperty } from '@nestjs/swagger';
import { CatalogIssueDto } from '../../shared/dto/catalog.response.dto';

export class ConfigurationCheckDto {
  @ApiProperty()
  isValid!: boolean;

  @ApiProperty({
    type: [CatalogIssueDto],
    description: 'Every reason at once. Stock is not one of them.',
  })
  errors!: CatalogIssueDto[];
}
