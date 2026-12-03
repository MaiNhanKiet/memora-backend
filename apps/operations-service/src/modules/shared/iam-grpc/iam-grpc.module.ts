import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OutboundGrpcConnection, readOutboundGrpcTarget } from '@app/common';

/** The one gRPC connection from Operations to IAM. Optional: unset means callers answer 503. */
export const IAM_GRPC = Symbol('IAM_GRPC');

@Module({
  providers: [
    {
      provide: IAM_GRPC,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new OutboundGrpcConnection({
          target: readOutboundGrpcTarget(
            config,
            'operations.iamGrpcUrl',
            'operations.iamInternalGrpcSecret',
          ),
          packages: ['memora.iam.v1'],
          protoFiles: ['iam/v1/iam.proto'],
        }),
    },
  ],
  exports: [IAM_GRPC],
})
export class IamGrpcModule {}
