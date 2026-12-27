import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NodeEnvName } from '@app/config';
import {
  ExperienceDatabaseService,
  type ExperienceDatabaseProbe,
} from '../persistence/prisma/experience-database.service';
import {
  buildExperienceReadinessReport,
  unavailableExperienceReport,
  type ExperienceHealthReport,
} from './experience-readiness';

@Injectable()
export class ExperienceReadinessService implements OnModuleInit {
  private readonly logger = new Logger(ExperienceReadinessService.name);

  constructor(
    private readonly database: ExperienceDatabaseService,
    private readonly config: ConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    const probe = await this.database.probe();
    if (this.toReport(probe).ready) {
      this.logger.log(
        `Experience PostgreSQL connected (database=${probe.database})`,
      );
      return;
    }
    this.logger.error('Experience PostgreSQL is not ready');
  }

  async report(): Promise<ExperienceHealthReport> {
    return this.toReport(await this.database.probe());
  }

  async isReady(): Promise<boolean> {
    const report = await this.report();
    return report.ready;
  }

  private toReport(probe: ExperienceDatabaseProbe): ExperienceHealthReport {
    if (
      !probe.connected ||
      probe.isV3 === undefined ||
      probe.superuser === undefined
    ) {
      return unavailableExperienceReport();
    }
    const report = buildExperienceReadinessReport({
      isV3: probe.isV3,
      superuser: probe.superuser,
      nodeEnv: this.config.getOrThrow<NodeEnvName>('experience.nodeEnv'),
    });
    if (report.database === 'rejected') {
      this.logger.warn(
        `Database "${probe.database}" is not a V3 database; run npm run prisma:experience:migrate:deploy on the V3 one`,
      );
    }
    if (report.runtimeRole === 'rejected') {
      this.logger.warn(
        'Experience PostgreSQL runtime must not be a superuser in production',
      );
    }
    return report;
  }
}
