import { SystemConfigurationsModule } from '../../shared/system-configurations/system-configurations.module';
import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ExperienceGrpcModule } from '../../shared/experience-grpc/experience-grpc.module';
import { IamGrpcModule } from '../../shared/iam-grpc/iam-grpc.module';
import { OrderMilestonesModule } from '../../shared/order-milestones/order-milestones.module';
import { ScheduledDeliveriesModule } from '../../fulfillment/appointments/scheduled-deliveries.module';
import {
  CLAIM_SLA_NOTIFIER,
  CLAIM_SLA_QUOTES,
  CLAIM_SLA_RECIPIENTS,
} from './application/claim-sla.ports';
import { CLAIM_SLA_REPOSITORY } from './application/claim-sla.repository';
import { ClaimSlaScanUseCase } from './application/claim-sla-scan.use-case';
import { ClaimSlaUseCases } from './application/claim-sla.use-cases';
import { CLAIM_SLA_QUEUE } from './claim-sla.constants';
import { ClaimSlaScanWorker } from './infrastructure/claim-sla-scan.worker';
import { CommerceClaimSlaQuotes } from './infrastructure/commerce-claim-sla-quotes.adapter';
import { ExperienceClaimSlaNotifier } from './infrastructure/experience-claim-sla-notifier.adapter';
import { IamClaimSlaRecipients } from './infrastructure/iam-claim-sla-recipients.adapter';
import { PrismaClaimSlaRepository } from './infrastructure/prisma-claim-sla.repository';
import { ClaimSlaGrpcController } from './presentation/claim-sla.grpc.controller';

/**
 * MF04 5.3 claim SLA: milestones, business holidays, pause/resume and the 15-minute scan.
 * The BullMQ root connection is registered once by SourceProcessingModule (global).
 */
@Module({
  imports: [
    BullModule.registerQueue({ name: CLAIM_SLA_QUEUE }),
    OrderMilestonesModule,
    IamGrpcModule,
    ExperienceGrpcModule,
    // Plan A4: MANAGER_ALERT_EMAIL.
    SystemConfigurationsModule,
    // B4/B5: a new holiday reports the home deliveries already booked on that date.
    ScheduledDeliveriesModule,
  ],
  controllers: [ClaimSlaGrpcController],
  providers: [
    ClaimSlaUseCases,
    ClaimSlaScanUseCase,
    ClaimSlaScanWorker,
    { provide: CLAIM_SLA_REPOSITORY, useClass: PrismaClaimSlaRepository },
    { provide: CLAIM_SLA_QUOTES, useClass: CommerceClaimSlaQuotes },
    { provide: CLAIM_SLA_RECIPIENTS, useClass: IamClaimSlaRecipients },
    { provide: CLAIM_SLA_NOTIFIER, useClass: ExperienceClaimSlaNotifier },
  ],
})
export class ClaimSlaModule {}
