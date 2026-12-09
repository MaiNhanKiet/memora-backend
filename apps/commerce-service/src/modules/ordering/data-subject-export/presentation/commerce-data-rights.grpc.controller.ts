import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  COMMERCE_DATA_RIGHTS_SERVICE_NAME,
  type CommerceDataSubjectExport,
  type ExportCommerceDataSubjectRequest,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { ExportCommerceDataSubjectUseCase } from '../application/export-commerce-data-subject.use-case';

/** DATA-01 (WP-C3): internal system RPC of the Experience data-rights job. No user actor. */
@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class CommerceDataRightsGrpcController {
  constructor(
    private readonly exportUseCase: ExportCommerceDataSubjectUseCase,
  ) {}

  @GrpcMethod(COMMERCE_DATA_RIGHTS_SERVICE_NAME, 'ExportDataSubject')
  exportDataSubject(
    request: ExportCommerceDataSubjectRequest,
  ): Promise<CommerceDataSubjectExport> {
    return this.exportUseCase.execute(request);
  }
}
