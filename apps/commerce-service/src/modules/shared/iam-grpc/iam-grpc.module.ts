import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OutboundGrpcConnection, readOutboundGrpcTarget } from '@app/common';
import { IAM_GRPC } from './iam-grpc.token';
import { StaffDirectory } from './staff-directory';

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
  ],
  exports: [StaffDirectory],
})
export class IamGrpcModule {}
