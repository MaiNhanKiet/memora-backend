import { Global, Module } from '@nestjs/common';
import { CommerceDatabaseService } from './commerce-database.service';

/** The one PostgreSQL pool of the process. Every Prisma client of this service reuses it. */
@Global()
@Module({
  providers: [CommerceDatabaseService],
  exports: [CommerceDatabaseService],
})
export class DatabaseModule {}
