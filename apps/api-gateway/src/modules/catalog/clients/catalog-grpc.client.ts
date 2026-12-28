import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import { ERROR_CODES, isRecord } from '@app/common';
import {
  CATALOG_ADMIN_SERVICE_NAME,
  CATALOG_BROWSE_SERVICE_NAME,
  CATALOG_PACKAGE,
  CATALOG_REASONS,
  type CatalogAdminServiceClient,
  type CatalogAdminServiceGrpcController,
  type CatalogBrowseServiceClient,
  type CatalogBrowseServiceGrpcController,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const COMMERCE_CATALOG_GRPC_CLIENT = 'COMMERCE_CATALOG_GRPC_CLIENT';

/** Templates and batches of variants also wait for the checks of their files. */
const FILE_CHECK_TIMEOUT_MS = 30_000;

export function commerceCatalogGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: COMMERCE_CATALOG_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.commerceGrpcUrl',
    protoPackage: CATALOG_PACKAGE,
    protoFile: 'catalog/v1/catalog.proto',
    optional: true,
  });
}

type Browse = CatalogBrowseServiceGrpcController;
type Admin = CatalogAdminServiceGrpcController;

@Injectable()
export class CatalogGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private browseService!: CatalogBrowseServiceClient;
  private adminService!: CatalogAdminServiceClient;

  constructor(
    @Inject(COMMERCE_CATALOG_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.commerceInternalGrpcSecret', {
      optional: true,
    });
  }

  onModuleInit(): void {
    this.browseService = this.grpcClient.getService(
      CATALOG_BROWSE_SERVICE_NAME,
    );
    this.adminService = this.grpcClient.getService(CATALOG_ADMIN_SERVICE_NAME);
  }

  /** The shared mapper drops the message of every 5xx; the screen must say why a save has to wait. */
  protected override mapError(error: unknown): HttpException {
    if (
      isRecord(error) &&
      error.details === CATALOG_REASONS.ASSET_CHECK_UNAVAILABLE
    ) {
      return new HttpException(
        {
          statusCode: HttpStatus.SERVICE_UNAVAILABLE,
          code: ERROR_CODES.SERVICE_UNAVAILABLE,
          message: CATALOG_REASONS.ASSET_CHECK_UNAVAILABLE,
        },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    return super.mapError(error);
  }

  /** What a customer may see: only what is on sale. */
  readonly browse: Browse = {
    listTemplates: (request) =>
      this.unary((metadata) =>
        this.browseService.listTemplates(request, metadata),
      ),
    getTemplate: (request) =>
      this.unary((metadata) =>
        this.browseService.getTemplate(request, metadata),
      ),
    listTemplateVariants: (request) =>
      this.unary((metadata) =>
        this.browseService.listTemplateVariants(request, metadata),
      ),
    listMaterials: (request) =>
      this.unary((metadata) =>
        this.browseService.listMaterials(request, metadata),
      ),
    listRingSizes: (request) =>
      this.unary((metadata) =>
        this.browseService.listRingSizes(request, metadata),
      ),
    listGemstones: (request) =>
      this.unary((metadata) =>
        this.browseService.listGemstones(request, metadata),
      ),
    checkConfiguration: (request) =>
      this.unary((metadata) =>
        this.browseService.checkConfiguration(request, metadata),
      ),
  };

  /** Everything, for the holder of `catalog.manage`. */
  readonly admin: Admin = {
    listTemplates: (request) =>
      this.unary((metadata) =>
        this.adminService.listTemplates(request, metadata),
      ),
    getTemplate: (request) =>
      this.unary((metadata) =>
        this.adminService.getTemplate(request, metadata),
      ),
    createTemplate: (request) =>
      this.unary(
        (metadata) => this.adminService.createTemplate(request, metadata),
        FILE_CHECK_TIMEOUT_MS,
      ),
    updateTemplate: (request) =>
      this.unary(
        (metadata) => this.adminService.updateTemplate(request, metadata),
        FILE_CHECK_TIMEOUT_MS,
      ),
    createVariants: (request) =>
      this.unary(
        (metadata) => this.adminService.createVariants(request, metadata),
        FILE_CHECK_TIMEOUT_MS,
      ),
    updateVariant: (request) =>
      this.unary(
        (metadata) => this.adminService.updateVariant(request, metadata),
        FILE_CHECK_TIMEOUT_MS,
      ),
    listMaterials: (request) =>
      this.unary((metadata) =>
        this.adminService.listMaterials(request, metadata),
      ),
    createMaterial: (request) =>
      this.unary((metadata) =>
        this.adminService.createMaterial(request, metadata),
      ),
    updateMaterial: (request) =>
      this.unary((metadata) =>
        this.adminService.updateMaterial(request, metadata),
      ),
    listGemstones: (request) =>
      this.unary((metadata) =>
        this.adminService.listGemstones(request, metadata),
      ),
    createGemstone: (request) =>
      this.unary(
        (metadata) => this.adminService.createGemstone(request, metadata),
        FILE_CHECK_TIMEOUT_MS,
      ),
    updateGemstone: (request) =>
      this.unary(
        (metadata) => this.adminService.updateGemstone(request, metadata),
        FILE_CHECK_TIMEOUT_MS,
      ),
    listGemstoneTypes: (request) =>
      this.unary((metadata) =>
        this.adminService.listGemstoneTypes(request, metadata),
      ),
    createGemstoneType: (request) =>
      this.unary((metadata) =>
        this.adminService.createGemstoneType(request, metadata),
      ),
    updateGemstoneType: (request) =>
      this.unary((metadata) =>
        this.adminService.updateGemstoneType(request, metadata),
      ),
  };
}
