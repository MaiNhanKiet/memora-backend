import { toSafeInt64 } from '@app/common';
import type {
  DeliveryRequest,
  OrderAddress,
  OrderAmounts,
  OrderDelivery,
  OrderDetail,
  OrderEngraving,
  OrderListItem,
  OrderPlaceRequest,
  OrderPreview,
  OrderPreviewRequest,
  OrderRing,
  PlacedOrder,
  PreviewEngraving,
  PreviewItem,
} from '@app/contracts';
import {
  toFileDto,
  toIssueDto,
} from '../../../catalog/shared/mappers/catalog-http.mapper';
import { toCartRing } from '../../../design/cart/mappers/cart-http.mapper';
import {
  toEngravingPlacementDto,
  toStonePlacementDto,
} from '../../../design/shared/mappers/design-parts-http.mapper';
import { toPriceEstimateLineDto } from '../../../pricing/estimates/mappers/price-estimate-http.mapper';
import {
  toDepositDto,
  toOrderPaymentDto,
} from '../../payments/mappers/order-payment-http.mapper';
import { toOrderShortageDto } from '../../shortages/mappers/shortages-http.mapper';
import type {
  ChangeFulfillmentBodyDto,
  DeliveryAddressBodyDto,
  PlaceOrderBodyDto,
  PreviewOrderBodyDto,
} from '../dto/orders.request.dto';
import type {
  DeliveryRequestDto,
  OrderAmountsDto,
  OrderDeliveryAddressDto,
  OrderDeliveryDto,
  OrderDto,
  OrderEngravingDto,
  OrderFieldsDto,
  OrderListItemDto,
  OrderPreviewDto,
  OrderRingDto,
  PlacedOrderDto,
  PreviewEngravingDto,
  PreviewItemDto,
} from '../dto/orders.response.dto';

export function toFulfillmentFields({
  fulfillmentMethod,
  deliveryAddress,
}: Pick<ChangeFulfillmentBodyDto, 'fulfillmentMethod' | 'deliveryAddress'>): {
  fulfillmentMethod: ChangeFulfillmentBodyDto['fulfillmentMethod'];
  deliveryAddress?: OrderAddress;
} {
  return {
    fulfillmentMethod,
    deliveryAddress: deliveryAddress
      ? toOrderAddress(deliveryAddress)
      : undefined,
  };
}

export function toOrderAddress(to: DeliveryAddressBodyDto): OrderAddress {
  return {
    address: to.address,
    lat: to.lat,
    lng: to.lng,
    note: to.note ?? undefined,
  };
}

export function toPreviewFields(
  body: PreviewOrderBodyDto,
): Omit<OrderPreviewRequest, 'actor'> {
  const { itemIds, buyNow } = body;
  return {
    itemIds,
    buyNow: buyNow
      ? {
          ring: toCartRing(buyNow),
          designId: buyNow.designId,
          quoteId: buyNow.quoteId,
        }
      : undefined,
    ...toFulfillmentFields(body),
  };
}

export function toPlaceFields(
  body: PlaceOrderBodyDto,
): Omit<OrderPlaceRequest, 'actor'> {
  return {
    ...toPreviewFields(body),
    recipientName: body.recipientName,
    recipientPhone: body.recipientPhone ?? undefined,
    expectedTotalVnd: String(body.expectedTotalVnd),
    engravingToken: body.engravingToken ?? undefined,
    engravingConfirmed: body.engravingConfirmed ?? false,
    storeVisitAccepted: body.storeVisitAccepted ?? false,
    acceptedUnclaimedDays: body.acceptedUnclaimedDays,
    returnUrl: body.returnUrl,
    cancelUrl: body.cancelUrl,
  };
}

export function toOrderPreviewDto(preview: OrderPreview): OrderPreviewDto {
  return {
    items: (preview.items ?? []).map(toPreviewItemDto),
    amounts: preview.amounts ? toAmountsDto(preview.amounts) : null,
    distanceKm: preview.distanceKm ?? null,
    issues: (preview.issues ?? []).map(toIssueDto),
    canOrder: preview.canOrder ?? false,
    engravingToken: preview.engravingToken ?? null,
    needsStoreVisit: preview.needsStoreVisit ?? false,
    pricedAt: preview.pricedAt,
    expectedCompletionDate: preview.expectedCompletionDate ?? null,
    unclaimedOrderDays: preview.unclaimedOrderDays,
  };
}

export function toPlacedOrderDto({
  order,
  deposit,
}: PlacedOrder): PlacedOrderDto {
  return { order: toOrderDto(order), deposit: toDepositDto(deposit) };
}

export function toOrderDto(order: OrderDetail): OrderDto {
  return {
    ...toOrderFieldsDto(order),
    rings: (order.rings ?? []).map(toOrderRingDto),
    payments: (order.payments ?? []).map(toOrderPaymentDto),
    shortages: (order.shortages ?? []).map(toOrderShortageDto),
  };
}

export function toOrderFieldsDto(order: OrderDetail): OrderFieldsDto {
  const { deliveryAddress: to } = order;
  return {
    orderId: order.orderId,
    orderCode: order.orderCode,
    status: order.status,
    fulfillmentMethod: order.fulfillmentMethod,
    recipientName: order.recipientName,
    recipientPhone: order.recipientPhone ?? null,
    deliveryAddress: to ? toOrderAddressDto(to) : null,
    amounts: toAmountsDto(order.amounts),
    customerActions: order.customerActions ?? [],
    deliveries: (order.deliveries ?? []).map(toOrderDeliveryDto),
    deliveryRequest: order.deliveryRequest
      ? toDeliveryRequestDto(order.deliveryRequest)
      : null,
    sameDayUntil: order.sameDayUntil ?? null,
    dayCancelledByStore: order.dayCancelledByStore ?? null,
    feeBackAtPickupVnd: order.feeBackAtPickupVnd
      ? toSafeInt64(order.feeBackAtPickupVnd)
      : null,
    expectedCompletionDate: order.expectedCompletionDate ?? null,
    cancelReason: order.cancelReason ?? null,
    createdAt: order.createdAt,
    completedAt: order.completedAt ?? null,
    receivedBy: order.receivedBy ?? null,
    updatedAt: order.updatedAt,
  };
}

export function toOrderAddressDto(to: OrderAddress): OrderDeliveryAddressDto {
  return {
    address: to.address,
    lat: to.lat ?? 0,
    lng: to.lng ?? 0,
    note: to.note ?? null,
  };
}

export function toDeliveryRequestDto(
  request: DeliveryRequest,
): DeliveryRequestDto {
  return {
    requestId: request.requestId,
    requestType: request.requestType,
    status: request.status,
    customerNote: request.customerNote ?? null,
    deliveryAddress: request.deliveryAddress
      ? toOrderAddressDto(request.deliveryAddress)
      : null,
    delivery: request.delivery ? toOrderDeliveryDto(request.delivery) : null,
    feeVnd: request.feeVnd === undefined ? null : toSafeInt64(request.feeVnd),
    replyNote: request.replyNote ?? null,
    createdAt: request.createdAt,
    repliedAt: request.repliedAt ?? null,
  };
}

export function toOrderDeliveryDto(delivery: OrderDelivery): OrderDeliveryDto {
  return {
    deliveryId: delivery.deliveryId,
    deliveryDate: delivery.deliveryDate,
    shift: delivery.shift,
    status: delivery.status,
    holdExpiresAt: delivery.holdExpiresAt ?? null,
    estimatedFrom: delivery.estimatedFrom ?? null,
    estimatedTo: delivery.estimatedTo ?? null,
    deliveredAt: delivery.deliveredAt ?? null,
    failureReason: delivery.failureReason ?? null,
    returnedAt: delivery.returnedAt ?? null,
    lostAt: delivery.lostAt ?? null,
    changeableUntil: delivery.changeableUntil ?? null,
    nextStep: delivery.nextStep ?? null,
  };
}

export function toOrderRingDto(ring: OrderRing): OrderRingDto {
  return {
    ringItemId: ring.ringItemId,
    itemNo: ring.itemNo,
    status: ring.status,
    designId: ring.designId,
    designType: ring.designType,
    templateName: ring.templateName,
    materialName: ring.materialName,
    ringSizeCode: ring.ringSizeCode,
    weightG: ring.weightG ?? null,
    model: ring.model ? toFileDto(ring.model) : null,
    templateId: ring.templateId ?? null,
    materialId: ring.materialId ?? null,
    materialColorHex: ring.materialColorHex ?? null,
    glbScale: ring.glbScale ?? null,
    stones: (ring.stones ?? []).map((stone) => ({
      positionCode: stone.positionCode,
      gemstoneId: stone.gemstoneId,
      quantity: stone.quantity,
      sku: stone.sku,
      name: stone.name,
      placements: (stone.placements ?? []).map(toStonePlacementDto),
    })),
    engravings: (ring.engravings ?? []).map(toOrderEngravingDto),
    priceVnd: toSafeInt64(ring.priceVnd),
    priceLines: (ring.priceLines ?? []).map(toPriceEstimateLineDto),
    quoteId: ring.quoteId ?? null,
    serialNo: ring.serialNo ?? null,
    expectedCompletionDate: ring.expectedCompletionDate ?? null,
    warrantyExpiresAt: ring.warrantyExpiresAt ?? null,
    memoryState: ring.memoryState ?? null,
  };
}

export function toOrderListItemDto(order: OrderListItem): OrderListItemDto {
  return {
    orderId: order.orderId,
    orderCode: order.orderCode,
    status: order.status,
    fulfillmentMethod: order.fulfillmentMethod,
    ringCount: order.ringCount,
    firstRingName: order.firstRingName,
    totalVnd: toSafeInt64(order.totalVnd),
    depositExpiresAt: order.depositExpiresAt ?? null,
    customerActions: order.customerActions ?? [],
    deliveryDate: order.deliveryDate ?? null,
    deliveryShift: order.deliveryShift ?? null,
    createdAt: order.createdAt,
  };
}

export function toAmountsDto(amounts: OrderAmounts): OrderAmountsDto {
  return {
    ringsVnd: toSafeInt64(amounts.ringsVnd),
    deliveryFeeVnd: toSafeInt64(amounts.deliveryFeeVnd),
    extraFeeVnd: toSafeInt64(amounts.extraFeeVnd),
    totalVnd: toSafeInt64(amounts.totalVnd),
    depositVnd: toSafeInt64(amounts.depositVnd),
    paidVnd: toSafeInt64(amounts.paidVnd),
    remainingVnd: toSafeInt64(amounts.remainingVnd),
  };
}

function toPreviewItemDto(item: PreviewItem): PreviewItemDto {
  return {
    itemId: item.itemId,
    designType: item.designType,
    designName: item.designName ?? null,
    templateName: item.templateName,
    materialName: item.materialName,
    ringSizeCode: item.ringSizeCode,
    coverImage: item.coverImage ? toFileDto(item.coverImage) : null,
    stones: (item.stones ?? []).map((stone) => ({
      positionCode: stone.positionCode,
      gemstoneId: stone.gemstoneId,
      quantity: stone.quantity,
      sku: stone.sku ?? null,
      name: stone.name ?? null,
    })),
    quantity: item.quantity,
    unitPriceVnd: toPrice(item.unitPriceVnd),
    subtotalVnd: toPrice(item.subtotalVnd),
    priceLines: (item.priceLines ?? []).map(toPriceEstimateLineDto),
    issues: (item.issues ?? []).map(toIssueDto),
    engravings: (item.engravings ?? []).map(toPreviewEngravingDto),
  };
}

function toPreviewEngravingDto(
  engraving: PreviewEngraving,
): PreviewEngravingDto {
  return { ...toEngravingContent(engraving), svg: engraving.svg ?? null };
}

function toOrderEngravingDto(engraving: OrderEngraving): OrderEngravingDto {
  return {
    engravingId: engraving.engravingId,
    ...toEngravingContent(engraving),
    status: engraving.status,
    artwork: engraving.artwork ? toFileDto(engraving.artwork) : null,
    confirmedAt: engraving.confirmedAt ?? null,
    placement: engraving.placement
      ? toEngravingPlacementDto(engraving.placement)
      : null,
  };
}

function toEngravingContent(engraving: PreviewEngraving | OrderEngraving) {
  const { engravingType, zoneCode } = engraving;
  const needsStoreVisit = engraving.needsStoreVisit ?? false;
  const both = { engravingType, zoneCode, needsStoreVisit };
  switch (engravingType) {
    case 'TEXT':
      return {
        ...both,
        text: engraving.text ?? '',
        font: engraving.font,
        heightMm: engraving.heightMm,
      };
    case 'SOUNDWAVE':
      return {
        ...both,
        style: engraving.style,
        // 0 is not on the wire.
        segmentStartMs: engraving.segmentStartMs ?? 0,
        sourceName: engraving.sourceName ?? null,
      };
    default:
      return {
        ...both,
        style: engraving.style,
        sourceName: engraving.sourceName ?? null,
      };
  }
}

function toPrice(amount: string | undefined): number | null {
  return amount === undefined ? null : toSafeInt64(amount);
}
