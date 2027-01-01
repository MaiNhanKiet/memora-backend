import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OutboundGrpcConnection, readOutboundGrpcTarget } from '@app/common';
import { IAM_GRPC } from './iam-grpc.token';
import { CounterPeople } from './counter-people';
import { StaffDirectory } from './staff-directory';
import { StaffPermissions } from './staff-permissions';

@Module({
  providers: [
    {
      provide: IAM_GRPC,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new OutboundGrpcConnection({
          target: readOutboundGrpcTarget(
            config,
            'commerce.iamGrpcUrl',
            'commerce.iamInternalGrpcSecret',
          ),
          packages: ['memora.iam.v1'],
          protoFiles: ['iam/v1/iam.proto'],
        }),
    },
    StaffDirectory,
    StaffPermissions,
    CounterPeople,
  ],
  exports: [StaffDirectory, StaffPermissions, CounterPeople],
})
export class IamGrpcModule {}
