import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  PERSONALIZATION_DATA_RIGHTS_SERVICE_NAME,
  type ErasePersonalizationDataRequest,
  type ErasePersonalizationDataResult,
  type ExportDataSubjectRequest,
  type OperationsDataSubjectExport,
} from '@app/contracts';
import { OperationsInternalGrpcAuthGuard } from '../../../../grpc/operations-internal-grpc-auth.guard';
import { ErasePersonalizationDataUseCase } from '../application/erase-personalization-data.use-case';
import { ExportDataSubjectUseCase } from '../application/export-data-subject.use-case';

/**
 * DATA-01 (WP-C3). Internal system RPCs: the guard verifies the caller's shared secret; the only
 * caller is the Experience data-rights job after an Admin approved the request.
 */
@Controller()
@UseGuards(OperationsInternalGrpcAuthGuard)
export class PersonalizationDataRightsGrpcController {
  constructor(
    private readonly exportUseCase: ExportDataSubjectUseCase,
    private readonly eraseUseCase: ErasePersonalizationDataUseCase,
  ) {}

  @GrpcMethod(PERSONALIZATION_DATA_RIGHTS_SERVICE_NAME, 'ExportDataSubject')
  exportDataSubject(
    request: ExportDataSubjectRequest,
  ): Promise<OperationsDataSubjectExport> {
    return this.exportUseCase.execute(request);
  }

  @GrpcMethod(
    PERSONALIZATION_DATA_RIGHTS_SERVICE_NAME,
    'ErasePersonalizationData',
  )
  erasePersonalizationData(
    request: ErasePersonalizationDataRequest,
  ): Promise<ErasePersonalizationDataResult> {
    return this.eraseUseCase.execute(request);
  }
}
