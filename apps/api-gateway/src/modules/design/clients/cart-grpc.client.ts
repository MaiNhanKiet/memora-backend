import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  CART_SERVICE_NAME,
  DESIGN_PACKAGE,
  type Cart,
  type CartCheckRequest,
  type CartClaimRequest,
  type CartItemAddRequest,
  type CartItemRemoveRequest,
  type CartItemUpdateRequest,
  type CartRequest,
  type DesignCartServiceClient,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const DESIGN_CART_GRPC_CLIENT = 'DESIGN_CART_GRPC_CLIENT';

export function designCartGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: DESIGN_CART_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.commerceGrpcUrl',
    protoPackage: DESIGN_PACKAGE,
    protoFile: 'design/v1/cart.proto',
    optional: true,
  });
}

@Injectable()
export class CartGrpcClient extends DomainGrpcClient implements OnModuleInit {
  private service!: DesignCartServiceClient;

  constructor(
    @Inject(DESIGN_CART_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.commerceInternalGrpcSecret', {
      optional: true,
    });
  }

  onModuleInit(): void {
    this.service =
      this.grpcClient.getService<DesignCartServiceClient>(CART_SERVICE_NAME);
  }

  getCart(request: CartRequest): Promise<Cart> {
    return this.unary((metadata) => this.service.getCart(request, metadata));
  }

  addCartItem(request: CartItemAddRequest): Promise<Cart> {
    return this.unary((metadata) =>
      this.service.addCartItem(request, metadata),
    );
  }

  updateCartItem(request: CartItemUpdateRequest): Promise<Cart> {
    return this.unary((metadata) =>
      this.service.updateCartItem(request, metadata),
    );
  }

  removeCartItem(request: CartItemRemoveRequest): Promise<Cart> {
    return this.unary((metadata) =>
      this.service.removeCartItem(request, metadata),
    );
  }

  checkCart(request: CartCheckRequest): Promise<Cart> {
    return this.unary((metadata) => this.service.checkCart(request, metadata));
  }

  claimGuestCart(request: CartClaimRequest): Promise<Cart> {
    return this.unary((metadata) =>
      this.service.claimGuestCart(request, metadata),
    );
  }
}
