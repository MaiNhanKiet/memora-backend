import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  PLATFORM_AUDIT_SERVICE_NAME,
  type ListAuditLogsRequest,
  type ListAuditLogsResponse,
  type PlatformAuditServiceGrpcController,
} from '@app/contracts';
import { ExperienceInternalGrpcAuthGuard } from '../../../../grpc/experience-internal-grpc-auth.guard';
import { ListAuditLogsUseCase } from '../application/audit.use-cases';

@Controller()
@UseGuards(ExperienceInternalGrpcAuthGuard)
export class AuditGrpcController implements PlatformAuditServiceGrpcController {
  constructor(private readonly listAuditLogsUseCase: ListAuditLogsUseCase) {}

  @GrpcMethod(PLATFORM_AUDIT_SERVICE_NAME, 'ListAuditLogs')
  listAuditLogs(request: ListAuditLogsRequest): Promise<ListAuditLogsResponse> {
    return this.listAuditLogsUseCase.execute(request);
  }
}
