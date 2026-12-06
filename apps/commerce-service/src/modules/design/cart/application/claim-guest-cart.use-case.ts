import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import type {
  ClaimGuestCartRequest,
  ClaimGuestCartResponse,
} from '@app/contracts';
import { isUUID } from 'class-validator';
import { CART_REPOSITORY, type CartRepository } from './cart.repository';

@Injectable()
export class ClaimGuestCartUseCase {
  constructor(
    @Inject(CART_REPOSITORY) private readonly repository: CartRepository,
  ) {}

  execute(request: ClaimGuestCartRequest): Promise<ClaimGuestCartResponse> {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    if (!isUUID(request.guestSessionId)) {
      throw new BadRequestException('A verified guest session is required');
    }
    return this.repository.claimGuestCart(actor.userId, request.guestSessionId);
  }
}
