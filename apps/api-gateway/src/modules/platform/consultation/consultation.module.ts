import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import {
  ConsultationGrpcClient,
  experienceConsultationGrpcClientOptions,
} from '../clients/consultation-grpc.client';
import { IamClientsModule } from '../../iam/clients/iam-clients.module';
import { ConsultationController } from './controllers/consultation.controller';

@Module({
  imports: [
    ClientsModule.registerAsync([experienceConsultationGrpcClientOptions()]),
    // AI-005 validates the guest session token through IAM.
    IamClientsModule,
  ],
  controllers: [ConsultationController],
  providers: [ConsultationGrpcClient],
  exports: [ConsultationGrpcClient],
})
export class ConsultationModule {}
