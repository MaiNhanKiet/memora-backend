import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiPreconditionFailedResponse,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { EngravingWaveDto } from '../../../personalization/engraving-sources/dto/engraving-wave.dto';
import {
  AdminQuoteRequestDto,
  QuotePreviewDto,
  QuoteVersionDto,
} from '../dto/quotes.response.dto';

function ApiQuoteRoute(
  permission: string,
  summary: string,
  description: string,
) {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({
      summary,
      description: `Requires ${permission}. ${description}`,
    }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse({
      description:
        'The permission is missing. `DESIGN_CUSTOMER_ONLY`: only a signed-in customer has designs.',
    }),
    ApiServiceUnavailableResponse(),
  );
}

const customerRoute = (summary: string, description: string) =>
  ApiQuoteRoute('`quote.request`', summary, description);
const managerRoute = (summary: string, description: string) =>
  ApiQuoteRoute('`quote.approve`', summary, description);

const invalidBody = () =>
  ApiBadRequestResponse({
    description:
      'The body is not valid. `QUOTE_DATA_INVALID`: fields that do not go together; `details` holds every reason.',
  });
const settingsUnavailable = () =>
  ApiServiceUnavailableResponse({
    description: '`SETTINGS_UNAVAILABLE`: a setting could not be read',
  });
const requestNotFound = () =>
  ApiNotFoundResponse({
    description:
      '`QUOTE_REQUEST_NOT_FOUND`: for a customer also a request of somebody else',
  });
const quoteNotFound = () =>
  ApiNotFoundResponse({
    description: '`QUOTE_NOT_FOUND`: also for a quote of somebody else',
  });

export function ApiRequestQuoteDocs() {
  return applyDecorators(
    customerRoute(
      'Ask for the price of a Custom ring',
      'Sends the design as it is now: one version. A Jeweler checks it, then a Manager makes the price. Changing the design later does not touch this version, nor its price.',
    ),
    ApiSuccessResponse({ type: QuoteVersionDto, status: 201 }),
    invalidBody(),
    ApiNotFoundResponse({
      description: '`DESIGN_NOT_FOUND`: also for a design of somebody else',
    }),
    ApiConflictResponse({
      description:
        '`QUOTE_REQUEST_PENDING`: another version waits for a Jeweler. `QUOTE_DESIGN_UNCHANGED`: a Jeweler already answered NEEDS_CHANGES or REJECTED to this same ring; the name and the memory do not count as a change. `QUOTE_REQUEST_LIMIT_REACHED`: the setting `quote_request_daily_limit`, cancelled requests included. `DESIGN_CHANGED`: the design changed at the same time. `DESIGN_ORDERED`.',
    }),
    ApiPreconditionFailedResponse({
      description:
        '`QUOTE_DESIGN_INCOMPLETE`: `details` holds all the `issues` of the design. `QUOTE_CUSTOM_ONLY`: a Preset has a price already.',
    }),
    ApiUnprocessableEntityResponse({
      description:
        '`ENGRAVING_AUDIO_SILENT`: nothing to hear in the three seconds of a sound wave',
    }),
    settingsUnavailable(),
  );
}

export function ApiListQuoteVersionsDocs() {
  return applyDecorators(
    customerRoute(
      'The versions of a design and their prices',
      'Newest first. Several versions can have a price at the same time.',
    ),
    ApiSuccessResponse({ type: QuoteVersionDto, isArray: true }),
    ApiNotFoundResponse({
      description: '`DESIGN_NOT_FOUND`: also for a design of somebody else',
    }),
  );
}

export function ApiCancelQuoteRequestDocs() {
  return applyDecorators(
    customerRoute(
      'Withdraw a request',
      'While it waits for a Jeweler or for its price. It still counts for the limit of the day. Repeated: the same answer.',
    ),
    ApiSuccessResponse({ type: QuoteVersionDto }),
    requestNotFound(),
    ApiConflictResponse({
      description:
        '`QUOTE_REQUEST_NOT_CANCELLABLE`: it already has a quote, or the Jeweler did not approve it',
    }),
  );
}

export function ApiRestoreQuoteVersionDocs() {
  return applyDecorators(
    customerRoute(
      'Go on from an earlier version',
      'The design becomes this version again, except its name, and is a draft to work on; what was changed since is lost, the versions that were sent stay. Open `designId` afterwards. A ring in the cart leaves the cart, and its price can be accepted again while it is in time.',
    ),
    ApiSuccessResponse({ type: QuoteVersionDto }),
    requestNotFound(),
    ApiConflictResponse({ description: '`DESIGN_ORDERED`' }),
  );
}

export function ApiAcceptQuoteDocs() {
  return applyDecorators(
    customerRoute(
      'Accept a price',
      'The design becomes this version again, except its name, and goes into the cart; what was changed since is lost. The prices of the other versions are closed. Repeated: the same answer. To undo it, take the ring out of the cart.',
    ),
    ApiSuccessResponse({ type: QuoteVersionDto }),
    quoteNotFound(),
    ApiConflictResponse({
      description:
        '`QUOTE_EXPIRED`. `QUOTE_NOT_OPEN`: rejected or closed. `CART_LIMIT_REACHED`: at most 50 items. `DESIGN_ORDERED`.',
    }),
  );
}

export function ApiRejectQuoteDocs() {
  return applyDecorators(
    customerRoute(
      'Refuse a price',
      'Final for this quote. The Manager can send another one for the same version.',
    ),
    ApiSuccessResponse({ type: QuoteVersionDto }),
    invalidBody(),
    quoteNotFound(),
    ApiConflictResponse({
      description:
        '`QUOTE_EXPIRED`. `QUOTE_NOT_OPEN`: already answered or closed; an accepted one is given back by taking the ring out of the cart.',
    }),
  );
}

export function ApiRenewQuoteDocs() {
  return applyDecorators(
    customerRoute(
      'Ask for a new price after a quote expired',
      'For the last quote of a version; no Jeweler looks at it again. Metal, stones and engravings cost what they cost now, the labor stays, and the ring takes as many days from today as it did when the last quote was sent. When the ring is made from a blank of the store and the quote expired at most 30 days ago, the new quote is the first of `quotes` in the answer. Else `stage` is WAITING_PRICE: a Manager makes the price and the customer gets a notice. Nothing is accepted: the customer still chooses `POST /quotes/:quoteId/accept` or an order with `buyNow`. Repeated while it waits: the same answer.',
    ),
    ApiSuccessResponse({ type: QuoteVersionDto }),
    quoteNotFound(),
    ApiConflictResponse({
      description:
        '`QUOTE_NOT_EXPIRED`: it was refused or closed, or a later one followed. `QUOTE_ALREADY_OPEN`: the version has a quote that is in time. `QUOTE_REQUEST_NOT_APPROVED`: a Jeweler looks at it again. `DESIGN_ORDERED`.',
    }),
    ApiPreconditionFailedResponse({
      description:
        'No new price, `details` says why. `QUOTE_NOT_POSSIBLE`: a blank or a stone is out of stock (`VARIANT_OUT_OF_STOCK`, `GEMSTONE_OUT_OF_STOCK`) or has no price now; later, or with another design. `QUOTE_DESIGN_INCOMPLETE`: something the customer chose is gone; only another design helps.',
    }),
    settingsUnavailable(),
  );
}

const staffRoute = (summary: string, description: string) =>
  ApiQuoteRoute(
    '`quote.assess` or `quote.approve`',
    summary,
    `${description} Without \`quote.approve\` the answer has no amount: \`estimate\` and \`quotes\` are absent.`,
  );

export function ApiListQuoteRequestsDocs() {
  return applyDecorators(
    staffRoute(
      'Requests for a price',
      'Those that wait for a Jeweler or a Manager first, then the oldest.',
    ),
    ApiSuccessResponse({
      type: AdminQuoteRequestDto,
      isArray: true,
      paginated: true,
    }),
    ApiBadRequestResponse({ description: 'A filter is not valid' }),
  );
}

export function ApiGetQuoteRequestDocs() {
  return applyDecorators(
    staffRoute(
      'One request',
      'With a link of ten minutes to the model of the customer, when there is one.',
    ),
    ApiSuccessResponse({ type: AdminQuoteRequestDto }),
    requestNotFound(),
  );
}

export function ApiDrawQuoteWaveDocs() {
  return applyDecorators(
    ApiQuoteRoute(
      '`quote.assess` or `quote.approve`',
      'A sound wave of a request as it will be engraved',
      'Of the design as it was sent. The recording itself is never given to staff.',
    ),
    ApiSuccessResponse({ type: EngravingWaveDto }),
    ApiNotFoundResponse({
      description:
        '`QUOTE_REQUEST_NOT_FOUND`. `QUOTE_WAVE_NOT_FOUND`: no sound wave in this zone. `ENGRAVING_SOURCE_NOT_FOUND`: the customer has deleted the recording.',
    }),
    ApiPreconditionFailedResponse({
      description:
        '`ENGRAVING_SOURCE_NOT_READY`: the recording was never cleaned',
    }),
    ApiUnprocessableEntityResponse({
      description:
        '`ENGRAVING_SEGMENT_OUT_OF_RANGE`: the part ends after the recording. `ENGRAVING_AUDIO_SILENT`: nothing to hear in these three seconds.',
    }),
    ApiServiceUnavailableResponse({
      description:
        '`ASSET_STORAGE_UNAVAILABLE` or `PROCESSING_WORKER_UNAVAILABLE`: call it again',
    }),
  );
}

export function ApiAssessQuoteRequestDocs() {
  return applyDecorators(
    ApiQuoteRoute(
      '`quote.assess`',
      'Say whether the ring can be made',
      'APPROVED: with the confirmed weight and measures, and the blank to use; it goes to a Manager. NEEDS_CHANGES and REJECTED: back to the customer with `reviewNote`. The answer never has an amount.',
    ),
    ApiSuccessResponse({ type: AdminQuoteRequestDto }),
    invalidBody(),
    requestNotFound(),
    ApiConflictResponse({
      description:
        '`QUOTE_REQUEST_NOT_PENDING`: somebody else was first, or the customer withdrew it',
    }),
    ApiPreconditionFailedResponse({
      description:
        '`QUOTE_BLANK_NOT_USABLE`: `details` says why: `RING_VARIANT_UNKNOWN`, `VARIANT_NOT_AVAILABLE`, `BLANK_MATERIAL_DIFFERENT`',
    }),
  );
}

const NOT_QUOTABLE =
  '`QUOTE_REQUEST_NOT_APPROVED`: a Jeweler has not approved it. `QUOTE_ALREADY_OPEN`: the customer can still accept the last quote, or did. `DESIGN_ORDERED`.';

export function ApiPreviewQuoteDocs() {
  return applyDecorators(
    managerRoute(
      'What the quote would be',
      'The same body and the same checks as sending it. Metal from the weight of the Jeweler, stones and engravings from the prices in effect now, labor as typed. Nothing is saved.',
    ),
    ApiSuccessResponse({ type: QuotePreviewDto }),
    invalidBody(),
    requestNotFound(),
    ApiConflictResponse({ description: NOT_QUOTABLE }),
    settingsUnavailable(),
  );
}

export function ApiSendQuoteDocs() {
  return applyDecorators(
    managerRoute(
      'Send a price to the customer',
      'Also after a quote expired or was rejected: the Jeweler does not have to look again. No stock is held.',
    ),
    ApiSuccessResponse({ type: AdminQuoteRequestDto, status: 201 }),
    invalidBody(),
    requestNotFound(),
    ApiConflictResponse({
      description: `${NOT_QUOTABLE} \`QUOTE_REQUEST_CHANGED\`: it was reviewed again at the same time.`,
    }),
    ApiPreconditionFailedResponse({
      description:
        '`QUOTE_NOT_POSSIBLE`: `details` holds the `issues` of the preview',
    }),
    settingsUnavailable(),
  );
}

export function ApiReturnQuoteRequestDocs() {
  return applyDecorators(
    managerRoute(
      'Send a request back to the Jeweler',
      'When the weight or a measure looks wrong. The customer sees "waiting for a Jeweler" and not the reason.',
    ),
    ApiSuccessResponse({ type: AdminQuoteRequestDto }),
    invalidBody(),
    requestNotFound(),
    ApiConflictResponse({
      description:
        '`QUOTE_REQUEST_NOT_APPROVED`. `QUOTE_REQUEST_QUOTED`: it has a quote, and the customer did not ask for a new one. `QUOTE_REQUEST_PENDING`: another version of the design waits for a Jeweler.',
    }),
  );
}
