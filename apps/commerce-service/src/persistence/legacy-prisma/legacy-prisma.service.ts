import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../../generated/legacy/client';
import { CommerceDatabaseService } from '../commerce-database.service';

/**
 * Prisma client of the OLD database `memora` (prisma/legacy), for the domains that are not rewritten
 * for V3 yet. Infrastructure layer only; do not use it in new code.
 * It reuses the service pool owned by CommerceDatabaseService, so there is one pool
 * per process. It does not connect at startup: the first query connects, and
 * /health/ready reports a database outage instead of crashing the process.
 */
@Injectable()
export class LegacyPrismaService
  extends PrismaClient
  implements OnModuleDestroy
{
  constructor(database: CommerceDatabaseService) {
    super({ adapter: new PrismaPg(database.getPool()) });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
