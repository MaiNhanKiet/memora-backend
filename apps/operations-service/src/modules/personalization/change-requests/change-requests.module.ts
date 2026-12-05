import { Module } from '@nestjs/common';
import { OrderContextModule } from '../shared/order-context/order-context.module';
import { CHANGE_REQUEST_REPOSITORY } from './application/change-request.repository';
import {
  CreateChangeRequestUseCase,
  DecideChangeRequestUseCase,
  ListChangeRequestsUseCase,
} from './application/change-request.use-cases';
import { PrismaChangeRequestRepository } from './infrastructure/prisma-change-request.repository';
import { ChangeRequestGrpcController } from './presentation/change-request.grpc.controller';

@Module({
  imports: [OrderContextModule],
  controllers: [ChangeRequestGrpcController],
  providers: [
    CreateChangeRequestUseCase,
    ListChangeRequestsUseCase,
    DecideChangeRequestUseCase,
    {
      provide: CHANGE_REQUEST_REPOSITORY,
      useClass: PrismaChangeRequestRepository,
    },
  ],
})
export class ChangeRequestsModule {}
