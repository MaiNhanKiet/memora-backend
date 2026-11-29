import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import {
  ConsultationGrpcClient,
  experienceConsultationGrpcClientOptions,
} from '../clients/consultation-grpc.client';
import { ConsultationController } from './controllers/consultation.controller';

@Module({
  imports: [
    ClientsModule.registerAsync([experienceConsultationGrpcClientOptions()]),
  ],
  controllers: [ConsultationController],
  providers: [ConsultationGrpcClient],
  exports: [ConsultationGrpcClient],
})
export class ConsultationModule {}
