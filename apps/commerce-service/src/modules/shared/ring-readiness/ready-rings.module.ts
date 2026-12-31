import { Global, Module } from '@nestjs/common';
import { ReadyRings } from './ready-rings';

/** Global: who speaks and who listens need the same one. */
@Global()
@Module({ providers: [ReadyRings], exports: [ReadyRings] })
export class ReadyRingsModule {}
