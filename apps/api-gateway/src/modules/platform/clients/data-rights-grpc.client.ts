import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  DATA_RIGHTS_SERVICE_NAME,
  EXPERIENCE_PACKAGE,
  type DataRightsGrpcClient,
  type DecideDataRightsRequest,
  type GetDataRightsRequest,
  type ListDataRightsRequestsRequest,
  type SubmitDataRightsRequest,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const EXPERIENCE_DATA_RIGHTS_CLIENT = 'EXPERIENCE_DATA_RIGHTS_CLIENT';

export function experienceDataRightsClientOptions() {
  return domainGrpcClientOptions({
    name: EXPERIENCE_DATA_RIGHTS_CLIENT,
    urlConfigKey: 'apiGateway.experienceGrpcUrl',
    protoPackage: EXPERIENCE_PACKAGE,
    protoFile: 'experience/v1/data-rights.proto',
    optional: true,
  });
}

@Injectable()
export class ExperienceDataRightsGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private service!: DataRightsGrpcClient;

  constructor(
    config: ConfigService,
    @Inject(EXPERIENCE_DATA_RIGHTS_CLIENT) private readonly grpc: ClientGrpc,
  ) {
    super(config, 'apiGateway.experienceInternalGrpcSecret', {
      optional: true,
    });
  }

  onModuleInit() {
    this.service = this.grpc.getService<DataRightsGrpcClient>(
      DATA_RIGHTS_SERVICE_NAME,
    );
  }

  submit(request: SubmitDataRightsRequest) {
    return this.unary((metadata) => this.service.submit(request, metadata));
  }

  list(request: ListDataRightsRequestsRequest) {
    return this.unary((metadata) => this.service.list(request, metadata));
  }

  get(request: GetDataRightsRequest) {
    return this.unary((metadata) => this.service.get(request, metadata));
  }

  decide(request: DecideDataRightsRequest) {
    return this.unary((metadata) => this.service.decide(request, metadata));
  }
}
