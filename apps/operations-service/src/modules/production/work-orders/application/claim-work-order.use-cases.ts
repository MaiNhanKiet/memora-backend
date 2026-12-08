import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  CLAIM_WORK_ORDER_REPOSITORY,
  type ClaimRepairFacts,
  type ClaimRepairInput,
  type ClaimWorkOrderRepository,
} from './claim-work-order.repository';
import {
  JEWELER_AUTHORIZATION,
  type JewelerAuthorization,
} from './work-order.repository';

/** Production side of AFTER-010. The after-sales use case supplies the claim rules. */
@Injectable()
export class ClaimWorkOrderUseCases {
  constructor(
    @Inject(CLAIM_WORK_ORDER_REPOSITORY)
    private readonly claimWork: ClaimWorkOrderRepository,
    @Inject(JEWELER_AUTHORIZATION)
    private readonly iam: JewelerAuthorization,
  ) {}

  planRepair(
    input: ClaimRepairInput,
    rules: (facts: ClaimRepairFacts) => void,
  ) {
    const reason = input.reason?.trim();
    if (
      ![input.claimId, input.requestId, input.routeId, input.managerId].every(
        (id) => isUUID(id),
      ) ||
      !reason ||
      reason.length > 1000 ||
      (input.expectedRouteVersion !== undefined &&
        (!Number.isInteger(input.expectedRouteVersion) ||
          input.expectedRouteVersion < 1))
    ) {
      throw new BadRequestException('Invalid claim repair');
    }
    return this.claimWork.planClaimRepair({ ...input, reason }, rules);
  }

  /** Routes for the claim's ring, with jewelers IAM still accepts. Same rules as planRepair. */
  async listRepairRoutes(
    claimId: string,
    rules: (facts: ClaimRepairFacts) => void,
  ) {
    if (!isUUID(claimId)) throw new BadRequestException('Invalid claim');
    const { routes } = await this.claimWork.listClaimRepairRoutes(
      claimId,
      rules,
    );
    const verified = new Map<string, Promise<boolean>>();
    return {
      routes: await Promise.all(
        routes.map(async (route) => {
          const candidates: string[] = [];
          for (const id of route.eligibleJewelerIds) {
            let eligible = verified.get(id);
            if (!eligible) {
              eligible = this.iam
                .requireEligible(id, false)
                .then(() => true)
                .catch((error: unknown) => {
                  if (error instanceof ConflictException) return false;
                  throw error;
                });
              verified.set(id, eligible);
            }
            if (await eligible) candidates.push(id);
          }
          return { ...route, eligibleJewelerIds: candidates };
        }),
      ),
    };
  }
}
