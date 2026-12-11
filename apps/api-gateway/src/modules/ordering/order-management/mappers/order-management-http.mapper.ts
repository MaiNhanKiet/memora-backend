import type {
  CreateFinalQuoteRequest,
  GetAdminOrderDetailsRequest,
  ListAdminOrdersRequest,
  PreviewFinalQuoteRequest,
  PublishFinalQuoteRequest,
  UpdateFinalQuoteRequest,
} from '@app/contracts';
import type {
  CreateFinalQuoteBodyDto,
  ListAdminOrdersQueryDto,
  PublishFinalQuoteBodyDto,
  UpdateFinalQuoteBodyDto,
} from '../dto';

export function toPreviewFinalQuoteGrpcRequest(
  orderId: string,
): PreviewFinalQuoteRequest {
  return { orderId };
}

/** Drops the informational `gemstone` hint of a preview line before the gRPC call. */
function withoutGemstoneHint<T extends { gemstone?: unknown }>(
  line: T,
): Omit<T, 'gemstone'> {
  const { gemstone, ...rest } = line;
  void gemstone;
  return rest;
}

export function toListAdminOrdersGrpcRequest(
  query: ListAdminOrdersQueryDto,
): ListAdminOrdersRequest {
  return {
    page: query.page,
    limit: query.limit,
    status: query.status,
    search: query.search,
    dateFrom: query.dateFrom,
    dateTo: query.dateTo,
    // CALL_DELIVERY_DATE is resolved in the Gateway from Operations follow-ups.
    ...(query.needsAction &&
      query.needsAction !== 'CALL_DELIVERY_DATE' && {
        needsAction: query.needsAction,
      }),
    ...(query.attention && { attention: query.attention }),
    ...(query.cancellationRequested === 'true' && {
      cancellationRequested: true,
    }),
    ...(query.sort && { sort: query.sort }),
    ...(query.stage && { stage: query.stage }),
  };
}

export function toGetAdminOrderDetailsGrpcRequest(
  orderId: string,
): GetAdminOrderDetailsRequest {
  return { orderId };
}

export function toCreateFinalQuoteGrpcRequest(
  orderId: string,
  body: CreateFinalQuoteBodyDto,
  staffUserId?: string,
): CreateFinalQuoteRequest {
  return {
    orderId,
    subtotalAmount: body.subtotalAmount,
    deliveryAmount: body.deliveryAmount,
    adjustmentAmount: body.adjustmentAmount,
    totalAmount: body.totalAmount,
    currency: body.currency,
    validUntil: body.validUntil,
    staffUserId,
    items: body.items.map(withoutGemstoneHint),
    ...(body.requestId ? { requestId: body.requestId } : {}),
  };
}

export function toUpdateFinalQuoteGrpcRequest(
  orderId: string,
  quoteId: string,
  body: UpdateFinalQuoteBodyDto,
  staffUserId?: string,
): UpdateFinalQuoteRequest {
  return {
    orderId,
    quoteId,
    subtotalAmount: body.subtotalAmount,
    deliveryAmount: body.deliveryAmount,
    adjustmentAmount: body.adjustmentAmount,
    totalAmount: body.totalAmount,
    validUntil: body.validUntil,
    staffUserId,
    items: body.items?.map(withoutGemstoneHint),
    ...(body.expectedRevision
      ? { expectedRevision: body.expectedRevision }
      : {}),
  };
}

export function toPublishFinalQuoteGrpcRequest(
  orderId: string,
  quoteId: string,
  staffUserId?: string,
  body?: PublishFinalQuoteBodyDto,
): PublishFinalQuoteRequest {
  return {
    orderId,
    quoteId,
    staffUserId,
    ...(body?.expectedRevision
      ? { expectedRevision: body.expectedRevision }
      : {}),
  };
}
