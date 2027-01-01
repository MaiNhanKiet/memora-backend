import { Controller, Get, Header, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { AuthenticatedPrincipal } from '@app/auth';
import { CurrentGuest } from '../../../../common/decorators/current-guest.decorator';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { ApiAllowGuest } from '../../../../common/docs/api-allow-guest';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import { toActorFromUserOrGuest } from '../../../../common/grpc/verified-actor';
import { RefundsGrpcClient } from '../../clients/refunds-grpc.client';
import {
  ApiGetOrderInvoiceDocs,
  ApiGetPaymentReceiptDocs,
  ApiListOrderDocumentsDocs,
} from '../docs/receipts-invoices.swagger';
import type {
  OrderDocumentDto,
  OrderInvoiceDto,
  PaymentReceiptDto,
} from '../dto/receipts-invoices.dto';
import {
  toOrderDocumentDtos,
  toOrderInvoiceDto,
  toPaymentReceiptDto,
} from '../mappers/receipts-invoices-http.mapper';

@ApiTags('commerce-orders')
@Controller('orders/:orderId')
@ApiAllowGuest({ verified: true })
export class ReceiptsInvoicesController {
  constructor(private readonly documents: RefundsGrpcClient) {}

  @Get('payments/:paymentId/receipt')
  @Header('Cache-Control', 'private, no-store')
  @ApiGetPaymentReceiptDocs()
  async receipt(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
  ): Promise<PaymentReceiptDto> {
    const actor = toActorFromUserOrGuest(user, guest);
    return toPaymentReceiptDto(
      await this.documents.getPaymentReceipt({ actor, orderId, paymentId }),
    );
  }

  @Get('documents')
  @Header('Cache-Control', 'private, no-store')
  @ApiListOrderDocumentsDocs()
  async files(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ): Promise<OrderDocumentDto[]> {
    const actor = toActorFromUserOrGuest(user, guest);
    return toOrderDocumentDtos(
      await this.documents.listOrderDocuments({ actor, orderId }),
    );
  }

  @Get('invoice')
  @Header('Cache-Control', 'private, no-store')
  @ApiGetOrderInvoiceDocs()
  async invoice(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ): Promise<OrderInvoiceDto> {
    const actor = toActorFromUserOrGuest(user, guest);
    return toOrderInvoiceDto(
      await this.documents.getOrderInvoice({ actor, orderId }),
    );
  }
}
