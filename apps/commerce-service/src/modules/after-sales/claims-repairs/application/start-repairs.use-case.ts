import { Inject, Injectable, Logger } from '@nestjs/common';
import { codeOf } from '../../../shared/experience-grpc/asset-files';
import { StaffDirectory } from '../../../shared/iam-grpc/staff-directory';
import { ClaimNotices } from '../../claims-shared/application/claim-notices';
import { ClaimSettings } from '../../claims-shared/application/claim-settings';
import {
  CLAIM_STORE,
  type ClaimStore,
} from '../../claims-shared/application/claim-store.port';
import { isReadyToStart } from '../../claims-shared/domain/claim-steps';
import type { StoredClaim } from '../../claims-shared/domain/stored-claim';
import { REPAIRS, type Repairs, type Workshop } from './repairs.port';

/**
 * Makes the work order of every claim that is agreed and has its ring here. Nobody starts one by hand: the
 * step that made the claim ready calls this after its commit, and a timer does it for those that wait.
 */
@Injectable()
export class StartRepairsUseCase {
  private readonly logger = new Logger(StartRepairsUseCase.name);

  constructor(
    @Inject(REPAIRS) private readonly repairs: Repairs,
    @Inject(CLAIM_STORE) private readonly claims: ClaimStore,
    private readonly staff: StaffDirectory,
    private readonly settings: ClaimSettings,
    private readonly notices: ClaimNotices,
  ) {}

  /** The claim as it is afterwards. The step before is saved and stays so, whatever happens here. */
  async after(
    claim: StoredClaim,
    clock = () => new Date(),
  ): Promise<StoredClaim> {
    if (!isReadyToStart(claim)) return claim;
    try {
      await this.start(claim.id, await this.readWorkshop(), clock);
      return (await this.claims.find({ claimId: claim.id })) ?? claim;
    } catch (error: unknown) {
      this.warn(claim.id, error);
      return claim;
    }
  }

  /** Safe at any time and in several processes at once. */
  async run(clock = () => new Date()): Promise<void> {
    const ids = await this.repairs.findReady();
    if (ids.length === 0) return;
    const workshop = await this.readWorkshop();
    for (const id of ids) {
      // One that fails does not hold up the others.
      try {
        await this.start(id, workshop, clock);
      } catch (error: unknown) {
        this.warn(id, error);
      }
    }
  }

  private async start(
    claimId: string,
    workshop: Workshop,
    clock: () => Date,
  ): Promise<void> {
    const started = await this.repairs.start(claimId, workshop, clock);
    if (!started) return;
    if ('work' in started) {
      this.notices.workAssigned(started.work, started.at);
    } else if (started.isNews) {
      this.notices.workWaits(
        { id: claimId, code: started.code },
        started.waitsFor,
        clock(),
      );
    }
  }

  private async readWorkshop(): Promise<Workshop> {
    // Without an answer of IAM nobody can be chosen: the same as nobody there.
    const [jewelerIds, managerIds, holidays] = await Promise.all([
      this.staff.activeUserIds('JEWELER').catch(() => []),
      this.staff.activeUserIds('MANAGER').catch(() => []),
      this.settings.holidays(),
    ]);
    return { jewelerIds, managerIds, holidays };
  }

  private warn(claimId: string, error: unknown): void {
    this.logger.warn(`Repair of ${claimId} did not start (${codeOf(error)})`);
  }
}
