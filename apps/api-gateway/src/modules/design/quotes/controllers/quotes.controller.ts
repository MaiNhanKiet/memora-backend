import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { QuoteGrpcClient } from '../../clients/quote-grpc.client';
import {
  ApiAcceptQuoteDocs,
  ApiCancelQuoteRequestDocs,
  ApiRestoreQuoteVersionDocs,
  ApiListQuoteVersionsDocs,
  ApiRejectQuoteDocs,
  ApiRenewQuoteDocs,
  ApiRequestQuoteDocs,
} from '../docs/quotes.swagger';
import {
  RejectQuoteBodyDto,
  RequestQuoteBodyDto,
} from '../dto/quotes.request.dto';
import type { QuoteVersionDto } from '../dto/quotes.response.dto';
import { toQuoteVersionDto } from '../mappers/quotes-http.mapper';

@ApiTags('design')
@Controller()
@RequirePermissions(PERMISSIONS.QUOTE_REQUEST)
export class QuotesController {
  constructor(private readonly quotes: QuoteGrpcClient) {}

  @Post('designs/:designId/quote-requests')
  @ApiRequestQuoteDocs()
  async request(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('designId', ParseUUIDPipe) designId: string,
    @Body() { customerNote }: RequestQuoteBodyDto,
  ): Promise<QuoteVersionDto> {
    return toQuoteVersionDto(
      await this.quotes.requestQuote({
        actor: toVerifiedActor(user),
        designId,
        customerNote: customerNote ?? undefined,
      }),
    );
  }

  @Get('designs/:designId/quote-requests')
  @Header('Cache-Control', 'private, no-store')
  @ApiListQuoteVersionsDocs()
  async list(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('designId', ParseUUIDPipe) designId: string,
  ): Promise<QuoteVersionDto[]> {
    const actor = toVerifiedActor(user);
    const { data = [] } = await this.quotes.listQuoteVersions({
      actor,
      designId,
    });
    return data.map(toQuoteVersionDto);
  }

  @Post('quote-requests/:requestId/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiCancelQuoteRequestDocs()
  async cancel(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('requestId', ParseUUIDPipe) requestId: string,
  ): Promise<QuoteVersionDto> {
    const actor = toVerifiedActor(user);
    return toQuoteVersionDto(
      await this.quotes.cancelQuoteRequest({ actor, requestId }),
    );
  }

  @Post('quote-requests/:requestId/restore')
  @HttpCode(HttpStatus.OK)
  @ApiRestoreQuoteVersionDocs()
  async restore(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('requestId', ParseUUIDPipe) requestId: string,
  ): Promise<QuoteVersionDto> {
    const actor = toVerifiedActor(user);
    return toQuoteVersionDto(
      await this.quotes.restoreQuoteVersion({ actor, requestId }),
    );
  }

  @Post('quotes/:quoteId/accept')
  @HttpCode(HttpStatus.OK)
  @ApiAcceptQuoteDocs()
  async accept(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('quoteId', ParseUUIDPipe) quoteId: string,
  ): Promise<QuoteVersionDto> {
    const actor = toVerifiedActor(user);
    return toQuoteVersionDto(await this.quotes.acceptQuote({ actor, quoteId }));
  }

  @Post('quotes/:quoteId/reject')
  @HttpCode(HttpStatus.OK)
  @ApiRejectQuoteDocs()
  async reject(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('quoteId', ParseUUIDPipe) quoteId: string,
    @Body() { reason }: RejectQuoteBodyDto,
  ): Promise<QuoteVersionDto> {
    return toQuoteVersionDto(
      await this.quotes.rejectQuote({
        actor: toVerifiedActor(user),
        quoteId,
        reason: reason ?? undefined,
      }),
    );
  }

  @Post('quotes/:quoteId/renew')
  @HttpCode(HttpStatus.OK)
  @ApiRenewQuoteDocs()
  async renew(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('quoteId', ParseUUIDPipe) quoteId: string,
  ): Promise<QuoteVersionDto> {
    const actor = toVerifiedActor(user);
    return toQuoteVersionDto(await this.quotes.renewQuote({ actor, quoteId }));
  }
}
