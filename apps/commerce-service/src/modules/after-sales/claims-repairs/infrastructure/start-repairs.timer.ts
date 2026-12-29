import { Injectable } from '@nestjs/common';
import { SweepTimer } from '../../../shared/sweep-timer';
import { StartRepairsUseCase } from '../application/start-repairs.use-case';

@Injectable()
export class StartRepairsTimer extends SweepTimer {
  constructor(private readonly repairs: StartRepairsUseCase) {
    super();
  }

  protected sweep(): Promise<void> {
    return this.repairs.run();
  }
}
