import { Global, Module } from '@nestjs/common';
import { DatabaseModule } from '../database.module';
import { LegacyPrismaService } from './legacy-prisma.service';

@Global()
@Module({
  imports: [DatabaseModule],
  providers: [LegacyPrismaService],
  exports: [LegacyPrismaService],
})
export class LegacyPrismaModule {}
