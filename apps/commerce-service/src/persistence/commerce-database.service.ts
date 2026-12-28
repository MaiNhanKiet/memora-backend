import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { toCommercePoolConnectionString } from '@app/config';
import { Pool } from 'pg';
import {
  COMMERCE_POOL_MAX,
  COMMERCE_POSTGRES_SCHEMAS,
} from './commerce-postgres.constants';

interface DatabaseProbeRow {
  database: string;
  superuser: boolean;
  isV3: boolean;
  isLegacy: boolean;
}

interface SchemaProbeRow {
  name: string;
}

export interface CommerceDatabaseProbe {
  readonly connected: boolean;
  readonly database?: string;
  readonly superuser?: boolean;
  /** Has the V3 catalog tables and none of the old ones. */
  readonly isV3?: boolean;
  readonly presentSchemas?: readonly string[];
}

@Injectable()
export class CommerceDatabaseService implements OnModuleDestroy {
  private readonly logger = new Logger(CommerceDatabaseService.name);
  private readonly pool: Pool;

  constructor(configService: ConfigService) {
    this.pool = new Pool({
      connectionString: toCommercePoolConnectionString(
        configService.getOrThrow<string>('commerce.databaseUrl'),
      ),
      max: COMMERCE_POOL_MAX,
      connectionTimeoutMillis: 5000,
      application_name: 'commerce-service',
      // Keep Prisma's UTC timestamp conversion aligned with PostgreSQL reservation deadlines.
      options: `-c search_path=${COMMERCE_POSTGRES_SCHEMAS.join(',')} -c timezone=UTC`,
    });
  }

  /** Shared pool for the Prisma clients. Owned and closed by this service. */
  getPool(): Pool {
    return this.pool;
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
    this.logger.log('Commerce PostgreSQL pool closed');
  }

  async probe(): Promise<CommerceDatabaseProbe> {
    try {
      await this.pool.query('SELECT 1');
      const meta = await this.pool.query<DatabaseProbeRow>(
        `SELECT current_database()::text AS database,
                r.rolsuper AS superuser,
                to_regclass('catalog.ring_variants') IS NOT NULL AS "isV3",
                to_regclass('catalog.template_variants') IS NOT NULL AS "isLegacy"
         FROM pg_catalog.pg_roles r
         WHERE r.rolname = current_user`,
      );
      const schemas = await this.pool.query<SchemaProbeRow>(
        `SELECT nspname::text AS name
         FROM pg_catalog.pg_namespace
         WHERE nspname = ANY($1::text[])`,
        [[...COMMERCE_POSTGRES_SCHEMAS]],
      );
      const row = meta.rows[0];
      if (!row) {
        this.logger.warn('Commerce PostgreSQL readiness probe failed (role)');
        return { connected: false };
      }
      return {
        connected: true,
        database: row.database,
        superuser: row.superuser,
        isV3: row.isV3 && !row.isLegacy,
        presentSchemas: schemas.rows.map((schema) => schema.name),
      };
    } catch (error) {
      this.logger.warn(
        `Commerce PostgreSQL readiness probe failed (${safeDbErrorCode(error)})`,
      );
      return { connected: false };
    }
  }
}

function safeDbErrorCode(error: unknown): string {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return 'unavailable';
  }
  const code = error.code;
  if (typeof code !== 'string') {
    return 'unavailable';
  }
  if (/^[0-9A-Z]{5}$/.test(code) || /^E[A-Z0-9_]+$/.test(code)) {
    return code;
  }
  return 'unavailable';
}
