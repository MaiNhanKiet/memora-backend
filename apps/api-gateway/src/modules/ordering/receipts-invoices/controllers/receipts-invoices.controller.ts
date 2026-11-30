import {
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { AuthenticatedPrincipal } from '@app/auth';
import { CurrentGuest } from '../../../../common/decorators/current-guest.decorator';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import { toActorFromUserOrGuest } from '../../../../common/grpc/verified-actor';
import { OrderingGrpcClient } from '../../clients/ordering-grpc.client';
import {
  ApiGetOrderInvoiceDocs,
  ApiGetPaymentReceiptDocs,
} from '../docs/receipts-invoices.swagger';
import { SalesDocumentQueryDto } from '../dto';
import {
  toGetOrderInvoiceGrpcRequest,
  toGetPaymentReceiptGrpcRequest,
  toSalesDocumentHttpResponse,
} from '../mappers/receipts-invoices-http.mapper';

@ApiTags('commerce-orders')
@Controller('orders')
export class ReceiptsInvoicesController {
  constructor(private readonly orderingClient: OrderingGrpcClient) {}

  // ---------------------------------------------------------------------------
  // [ORDER-021] GET /api/v1/orders/:orderId/payments/:transactionId/receipt
  // ---------------------------------------------------------------------------
  @Get(':orderId/payments/:transactionId/receipt')
  @Header('Cache-Control', 'private, no-store')
  @ApiGetPaymentReceiptDocs()
  async getPaymentReceipt(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('transactionId', ParseUUIDPipe) transactionId: string,
    @Query() query: SalesDocumentQueryDto,
  ) {
    const actor = toActorFromUserOrGuest(principal, guest);
    const includePdf = query.format === 'pdf';
    const receipt = await this.orderingClient.getPaymentReceipt(
      toGetPaymentReceiptGrpcRequest(actor, orderId, transactionId, includePdf),
    );
    return toSalesDocumentHttpResponse(
      receipt,
      includePdf,
      `/api/v1/orders/${orderId}/payments/${transactionId}/receipt?format=pdf`,
      `receipt-${transactionId}.pdf`,
    );
  }

  // ---------------------------------------------------------------------------
  // [ORDER-022] GET /api/v1/orders/:orderId/invoice
  // ---------------------------------------------------------------------------
  @Get(':orderId/invoice')
  @Header('Cache-Control', 'private, no-store')
  @ApiGetOrderInvoiceDocs()
  async getOrderInvoice(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Query() query: SalesDocumentQueryDto,
  ) {
    const actor = toActorFromUserOrGuest(principal, guest);
    const includePdf = query.format === 'pdf';
    const invoice = await this.orderingClient.getOrderInvoice(
      toGetOrderInvoiceGrpcRequest(actor, orderId, includePdf),
    );
    return toSalesDocumentHttpResponse(
      invoice,
      includePdf,
      `/api/v1/orders/${orderId}/invoice?format=pdf`,
      `invoice-${orderId}.pdf`,
    );
  }
}
