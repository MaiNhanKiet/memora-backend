import { Module } from '@nestjs/common';
import { MemoryGrantsModule } from '../grants/memory-grants.module';
import { MemoryArScanController } from './controllers/memory-ar-scan.controller';

/** AR scan (2026-12-11): public ring scan, reuses the Experience memory client. */
@Module({
  imports: [MemoryGrantsModule],
  controllers: [MemoryArScanController],
})
export class MemoryArScanModule {}
