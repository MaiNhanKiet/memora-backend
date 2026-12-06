import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
} from '@nestjs/common';
import type { AbandonCartRequest, AbandonCartResponse } from '@app/contracts';
import { isUUID } from 'class-validator';
import { CART_REPOSITORY, type CartRepository } from './cart.repository';
import { validateCartActor } from './cart.validation';

@Injectable()
export class AbandonCartUseCase {
  constructor(
    @Inject(CART_REPOSITORY)
    private readonly repository: CartRepository,
  ) {}

  async execute(request: AbandonCartRequest): Promise<AbandonCartResponse> {
    const actor = validateCartActor(request.actor);
    if (!isUUID(request.expectedCartId)) {
      throw new BadRequestException('expectedCartId must be a UUID');
    }
    const cartId = request.expectedCartId.toLowerCase();
    if (!(await this.repository.abandonActiveCart(actor, cartId))) {
      throw new ConflictException(
        'The current cart changed or expired; reload the cart',
      );
    }

    return {
      cartId,
      status: 'ABANDONED',
    };
  }
}
