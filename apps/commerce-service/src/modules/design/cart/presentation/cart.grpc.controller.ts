import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  CART_SERVICE_NAME,
  type Cart,
  type CartCheckRequest,
  type CartClaimRequest,
  type CartItemAddRequest,
  type CartItemRemoveRequest,
  type CartItemUpdateRequest,
  type CartRequest,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { CartUseCases } from '../application/cart.use-cases';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class CartGrpcController {
  constructor(private readonly cart: CartUseCases) {}

  @GrpcMethod(CART_SERVICE_NAME, 'GetCart')
  getCart(request: CartRequest): Promise<Cart> {
    return this.cart.get(request);
  }

  @GrpcMethod(CART_SERVICE_NAME, 'AddCartItem')
  addCartItem(request: CartItemAddRequest): Promise<Cart> {
    return this.cart.add(request);
  }

  @GrpcMethod(CART_SERVICE_NAME, 'UpdateCartItem')
  updateCartItem(request: CartItemUpdateRequest): Promise<Cart> {
    return this.cart.update(request);
  }

  @GrpcMethod(CART_SERVICE_NAME, 'RemoveCartItem')
  removeCartItem(request: CartItemRemoveRequest): Promise<Cart> {
    return this.cart.remove(request);
  }

  @GrpcMethod(CART_SERVICE_NAME, 'CheckCart')
  checkCart(request: CartCheckRequest): Promise<Cart> {
    return this.cart.check(request);
  }

  @GrpcMethod(CART_SERVICE_NAME, 'ClaimGuestCart')
  claimGuestCart(request: CartClaimRequest): Promise<Cart> {
    return this.cart.claim(request);
  }
}
