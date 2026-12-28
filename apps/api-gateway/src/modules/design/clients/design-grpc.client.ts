import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import type {
  CartServiceClient,
  DesignCodeRequest,
  PreviewDesignCodeResponse,
  RedeemDesignCodeResponse,
  DuplicateDesignDraftRequest,
  DuplicateDesignDraftResponse,
  GetDesignDraftRequest,
  GetDesignDraftResponse,
} from '@app/contracts';
import { DomainGrpcClient } from '../../../common/grpc/domain-grpc';

export const COMMERCE_CART_GRPC_CLIENT = 'COMMERCE_CART_GRPC_CLIENT';

/** The routes of `drafts`. Their RPCs are in the legacy Commerce code until the Design step. */
@Injectable()
export class DesignGrpcClient extends DomainGrpcClient implements OnModuleInit {
  private cartService!: CartServiceClient;

  constructor(
    @Inject(COMMERCE_CART_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.commerceInternalGrpcSecret', {
      optional: true,
    });
  }

  onModuleInit(): void {
    this.cartService =
      this.grpcClient.getService<CartServiceClient>('CartService');
  }

  previewDesignCode(
    request: DesignCodeRequest,
  ): Promise<PreviewDesignCodeResponse> {
    return this.unary((metadata) =>
      this.cartService.previewDesignCode(request, metadata),
    );
  }

  redeemDesignCode(
    request: DesignCodeRequest,
  ): Promise<RedeemDesignCodeResponse> {
    return this.unary((metadata) =>
      this.cartService.redeemDesignCode(request, metadata),
    );
  }

  getDesignDraft(
    request: GetDesignDraftRequest,
  ): Promise<GetDesignDraftResponse> {
    return this.unary((metadata) =>
      this.cartService.getDesignDraft(request, metadata),
    );
  }

  duplicateDesignDraft(
    request: DuplicateDesignDraftRequest,
  ): Promise<DuplicateDesignDraftResponse> {
    return this.unary((metadata) =>
      this.cartService.duplicateDesignDraft(request, metadata),
    );
  }
}
