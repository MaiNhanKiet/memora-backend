import { Controller, Get, Header, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { RefundsGrpcClient } from '../../clients/refunds-grpc.client';
import { ApiListStaffOrderDocumentsDocs } from '../docs/receipts-invoices.swagger';
import type { OrderDocumentDto } from '../dto/receipts-invoices.dto';
import { toOrderDocumentDtos } from '../mappers/receipts-invoices-http.mapper';

@ApiTags('commerce-admin-orders')
@Controller('admin/orders/:orderId/documents')
@RequirePermissions(PERMISSIONS.ORDER_READ)
export class AdminOrderDocumentsController {
  constructor(private readonly documents: RefundsGrpcClient) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ApiListStaffOrderDocumentsDocs()
  async list(
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ): Promise<OrderDocumentDto[]> {
    return toOrderDocumentDtos(
      await this.documents.listStaffOrderDocuments({ orderId }),
    );
  }
}
