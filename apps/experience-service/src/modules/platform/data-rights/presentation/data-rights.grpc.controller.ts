import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  DATA_RIGHTS_SERVICE_NAME,
  type DecideDataRightsRequest,
  type GetDataRightsRequest,
  type ListDataRightsRequestsRequest,
  type SubmitDataRightsRequest,
} from '@app/contracts';
import { ExperienceInternalGrpcAuthGuard } from '../../../../grpc/experience-internal-grpc-auth.guard';
import { DataRightsUseCases } from '../application/data-rights.use-cases';

@Controller()
@UseGuards(ExperienceInternalGrpcAuthGuard)
export class DataRightsGrpcController {
  constructor(private readonly cases: DataRightsUseCases) {}

  @GrpcMethod(DATA_RIGHTS_SERVICE_NAME, 'Submit')
  submit(request: SubmitDataRightsRequest) {
    return this.cases.submit(request);
  }

  @GrpcMethod(DATA_RIGHTS_SERVICE_NAME, 'List')
  list(request: ListDataRightsRequestsRequest) {
    return this.cases.list(request);
  }

  @GrpcMethod(DATA_RIGHTS_SERVICE_NAME, 'Get')
  get(request: GetDataRightsRequest) {
    return this.cases.get(request);
  }

  @GrpcMethod(DATA_RIGHTS_SERVICE_NAME, 'Decide')
  decide(request: DecideDataRightsRequest) {
    return this.cases.decide(request);
  }
}
