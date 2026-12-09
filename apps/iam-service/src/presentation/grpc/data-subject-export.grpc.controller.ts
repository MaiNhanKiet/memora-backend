import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import type {
  DataSubjectProfileExport,
  ExportDataSubjectProfileRequest,
} from '@app/contracts';
import { DataSubjectExportService } from '../../application/users/data-subject-export.service';
import { requireCustomerIdentityId } from './grpc-request';
import { InternalGrpcAuthGuard } from './internal-grpc-auth.guard';

/** DATA-01 (WP-C3): internal system RPC of the Experience data-rights job. No user actor. */
@Controller()
@UseGuards(InternalGrpcAuthGuard)
export class DataSubjectExportGrpcController {
  constructor(private readonly exports: DataSubjectExportService) {}

  @GrpcMethod('IamService', 'ExportDataSubjectProfile')
  exportDataSubjectProfile(
    request: ExportDataSubjectProfileRequest,
  ): Promise<DataSubjectProfileExport> {
    return this.exports.exportProfile(
      requireCustomerIdentityId(request.customerIdentityId),
    );
  }
}
