import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  Patch,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { AuthenticatedPrincipal } from '@app/auth';
import { AllowGuest } from '@app/common';
import { CurrentGuest } from '../../../../common/decorators/current-guest.decorator';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import { toActorFromUserOrGuest } from '../../../../common/grpc/verified-actor';
import { IamGrpcClient } from '../../../iam/clients/iam-grpc.client';
import { CartGrpcClient } from '../../clients/cart-grpc.client';
import {
  ApiAddCartItemDocs,
  ApiClaimGuestCartDocs,
  ApiGetCartDocs,
  ApiRemoveCartItemDocs,
  ApiUpdateCartItemDocs,
  ApiValidateCheckoutDocs,
} from '../docs/cart.swagger';
import {
  AddCartItemBodyDto,
  CartItemParamDto,
  UpdateCartItemBodyDto,
  ValidateCheckoutBodyDto,
} from '../dto/cart.request.dto';
import type { CartDto } from '../dto/cart.response.dto';
import { toCartDto, toCartRing } from '../mappers/cart-http.mapper';

const MAX_TOKEN_LENGTH = 4096;

@ApiTags('commerce-cart')
@Controller('cart')
export class CartController {
  constructor(
    private readonly cart: CartGrpcClient,
    private readonly iam: IamGrpcClient,
  ) {}

  @AllowGuest({ session: true, verified: true })
  @Get()
  @ApiGetCartDocs()
  async getCart(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
  ): Promise<CartDto> {
    const actor = toActorFromUserOrGuest(user, guest);
    return toCartDto(await this.cart.getCart({ actor }));
  }

  @AllowGuest({ session: true, verified: true })
  @Post('items')
  @ApiAddCartItemDocs()
  async addCartItem(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Body() body: AddCartItemBodyDto,
  ): Promise<CartDto> {
    const actor = toActorFromUserOrGuest(user, guest);
    return toCartDto(
      await this.cart.addCartItem({
        actor,
        ring: toCartRing(body),
        designId: body.designId,
        quantity: body.quantity ?? undefined,
      }),
    );
  }

  @AllowGuest({ session: true, verified: true })
  @Patch('items/:itemId')
  @ApiUpdateCartItemDocs()
  async updateCartItem(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param() { itemId }: CartItemParamDto,
    @Body() body: UpdateCartItemBodyDto,
  ): Promise<CartDto> {
    const actor = toActorFromUserOrGuest(user, guest);
    return toCartDto(
      await this.cart.updateCartItem({
        actor,
        itemId,
        ring: toCartRing(body),
        quantity: body.quantity,
      }),
    );
  }

  @AllowGuest({ session: true, verified: true })
  @Delete('items/:itemId')
  @ApiRemoveCartItemDocs()
  async removeCartItem(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param() { itemId }: CartItemParamDto,
  ): Promise<CartDto> {
    const actor = toActorFromUserOrGuest(user, guest);
    return toCartDto(await this.cart.removeCartItem({ actor, itemId }));
  }

  @AllowGuest({ session: true, verified: true })
  @Post('validate-checkout')
  @HttpCode(HttpStatus.OK)
  @ApiValidateCheckoutDocs()
  async validateCheckout(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Body() { itemIds }: ValidateCheckoutBodyDto,
  ): Promise<CartDto> {
    const actor = toActorFromUserOrGuest(user, guest);
    return toCartDto(await this.cart.checkCart({ actor, itemIds }));
  }

  /** A guest session alone cannot claim: it needs the account or the verified guest to move to. */
  @AllowGuest({ verified: true })
  @Post('claim-guest')
  @HttpCode(HttpStatus.OK)
  @ApiClaimGuestCartDocs()
  async claimGuestCart(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Headers('x-guest-session') sessionToken: string | undefined,
  ): Promise<CartDto> {
    const actor = toActorFromUserOrGuest(user, guest);
    const guestSessionId = await this.guestSessionId(sessionToken?.trim());
    return toCartDto(await this.cart.claimGuestCart({ actor, guestSessionId }));
  }

  private async guestSessionId(token: string | undefined): Promise<string> {
    if (!token || token.length > MAX_TOKEN_LENGTH) {
      throw new BadRequestException('GUEST_SESSION_REQUIRED');
    }
    try {
      return (await this.iam.validateGuestSession(token)).guestSessionId;
    } catch (error: unknown) {
      if (error instanceof HttpException && error.getStatus() === 401) {
        throw new UnauthorizedException('GUEST_SESSION_INVALID');
      }
      throw error;
    }
  }
}
