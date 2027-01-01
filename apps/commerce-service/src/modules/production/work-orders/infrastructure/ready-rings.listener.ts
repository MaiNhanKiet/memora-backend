import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { concatMap, type Subscription } from 'rxjs';
import { codeOf } from '../../../shared/experience-grpc/asset-files';
import {
  ReadyRings,
  type RingsChange,
} from '../../../shared/ring-readiness/ready-rings';
import { ReadyRingsUseCase } from '../application/ready-rings.use-case';

/** One change after the other: the stock never speaks of a ring that is being given out. */
@Injectable()
export class ReadyRingsListener
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(ReadyRingsListener.name);
  private subscription?: Subscription;

  constructor(
    private readonly readyRings: ReadyRings,
    private readonly rings: ReadyRingsUseCase,
  ) {}

  onApplicationBootstrap(): void {
    this.subscription = this.readyRings.changes
      .pipe(concatMap((change) => this.handle(change)))
      .subscribe();
  }

  onModuleDestroy(): void {
    this.subscription?.unsubscribe();
  }

  private async handle(change: RingsChange): Promise<void> {
    try {
      await this.rings.handle(change);
    } catch (error: unknown) {
      this.logger.error(`${change.kind} was left out (${codeOf(error)})`);
    }
  }
}
