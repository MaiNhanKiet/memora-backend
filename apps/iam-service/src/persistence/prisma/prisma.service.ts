import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { PrismaClient } from '../../../generated/prisma/client';
import { assertIamV3Database } from './iam-database.guard';
import { IAM_POSTGRES_SCHEMA } from './iam-postgres.constants';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);
  private readonly pool: Pool;

  constructor(configService: ConfigService) {
    const connectionString =
      configService.getOrThrow<string>('iam.databaseUrl');
    const pool = new Pool({
      connectionString,
      max: 10,
      options: `-c search_path=${IAM_POSTGRES_SCHEMA}`,
    });

    super({
      adapter: new PrismaPg(pool, {
        schema: IAM_POSTGRES_SCHEMA,
      }),
    });

    this.pool = pool;
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.$connect();
    } catch {
      // The driver message may hold the connection string.
      this.logger.error('IAM Prisma connection failed');
      throw new Error('IAM Prisma connection failed');
    }
    const database = await assertIamV3Database(this, IAM_POSTGRES_SCHEMA);

    this.logger.log(
      `IAM PostgreSQL connected (database=${database}, schema=${IAM_POSTGRES_SCHEMA})`,
    );
  }

  async onModuleDestroy(): Promise<void> {
    try {
      await this.$disconnect();
    } finally {
      await this.pool.end();
      this.logger.log('IAM Prisma disconnected');
    }
  }
}
