import { Injectable } from '@nestjs/common';
import { SweepTimer } from '../../../shared/sweep-timer';
import { AssignNewRingsUseCase } from '../application/assign-new-rings.use-case';

@Injectable()
export class AssignNewRingsTimer extends SweepTimer {
  // Staff look for the ring right after the deposit.
  protected override readonly everyMs = 10_000;

  constructor(private readonly rings: AssignNewRingsUseCase) {
    super();
  }

  protected sweep(): Promise<void> {
    return this.rings.run();
  }
}
