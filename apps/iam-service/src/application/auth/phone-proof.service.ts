import { Inject, Injectable, Logger } from '@nestjs/common';
import { RedisPhoneProofStore } from '../../persistence/redis/phone-proof.store';
import {
  PHONE_PROOF_MAX_AGE_SECONDS,
  PHONE_PROOF_VERIFIER,
  phoneProofInvalid,
  type PhoneProofVerifier,
} from './phone-proof.verifier';

/** Longer than any token can still pass the age check, clock skew included. */
const USED_PROOF_TTL_SECONDS = PHONE_PROOF_MAX_AGE_SECONDS + 5 * 60;

@Injectable()
export class PhoneProofService {
  private readonly logger = new Logger(PhoneProofService.name);

  constructor(
    @Inject(PHONE_PROOF_VERIFIER)
    private readonly verifier: PhoneProofVerifier,
    private readonly store: RedisPhoneProofStore,
  ) {}

  /**
   * Runs `use` with the proven phone. The token is spent only when `use` says so; when it
   * throws or changed nothing, the same token can be sent again.
   */
  async withProof<T>(
    idToken: string,
    use: (phone: string) => Promise<{ spent: boolean; result: T }>,
  ): Promise<T> {
    const proof = await this.verifier.verify(idToken);
    if (!(await this.store.claim(proof.proofId, USED_PROOF_TTL_SECONDS))) {
      throw phoneProofInvalid();
    }
    let spent = false;
    try {
      const outcome = await use(proof.phone);
      spent = outcome.spent;
      return outcome.result;
    } finally {
      if (!spent) {
        await this.store.release(proof.proofId).catch(() => {
          // The person needs a new SMS; nothing was changed.
          this.logger.error('Phone proof release failed');
        });
      }
    }
  }
}
