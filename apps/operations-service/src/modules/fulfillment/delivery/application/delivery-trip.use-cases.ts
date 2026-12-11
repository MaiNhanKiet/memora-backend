import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { isISO8601, isUUID } from 'class-validator';
import { createHash } from 'node:crypto';
import {
  DELIVERY_CUSTODY_ACTIONS,
  DELIVERY_DISPATCH_ISSUES,
  DELIVERY_PACKAGE_CONDITIONS,
  SHIPPER_TRIP_ACTIONS,
  MANAGED_DELIVERY_TRIP_ACTIONS,
  TRIP_PUBLISH_BEFORE_RESPONSE_DEADLINE,
  type ActOnManagedDeliveryTripRequest,
  type DeliveryDispatchManifest,
  type DispatchManifestRingItem,
  type GetDeliveryDispatchManifestRequest,
  type ActOnOwnDeliveryTripRequest,
  type RecordDeliveryCustodyRequest,
  type GetOwnDeliveryDashboardRequest,
  type GetOwnDeliveryRequest,
  type GetOrderProductionContextResponse,
  type ListOwnDeliveryHistoryRequest,
  type ListOwnDeliveryHistoryResponse,
  type OwnDeliveryDetail,
  type OwnDeliveryFulfillmentModeChange,
  type ListDeliveryTripsRequest,
  type ListDeliveryTripsResponse,
  type OwnDeliveryDashboard,
  type PreviewIncidentResolutionRequest,
  type DeliveryTripRevisionRequest,
  type ReassignDeliveryTripShipperRequest,
  type DeliveryTripSummary,
  type SetDraftDeliveryTripRequest,
  type SetDeliveryTripManifestRequest,
} from '@app/contracts';
import {
  ORDER_MILESTONES,
  type OrderMilestones,
} from '../../../shared/order-milestones/order-milestones.port';
import {
  isWindowResponseOpen,
  windowResponseDeadline,
} from '../../shared/delivery-window/delivery-window-deadline';
import {
  DELIVERY_FEASIBILITY,
  type DeliveryFeasibility,
} from '../../appointments/application/delivery-feasibility.port';
import { DeliveryUseCases } from './delivery.use-cases';
import { withOrderReadiness } from './shipper-eligibility';
import {
  DELIVERY_STAFF_AUTHORIZATION,
  type DeliveryStaffAuthorization,
} from './delivery.repository';
import {
  DELIVERY_TRIP_REPOSITORY,
  type DeliveryTripRepository,
} from './delivery-trip.repository';
import { SystemConfigurationReader } from '../../../shared/system-configurations/system-configuration.reader';
import {
  SHIPPER_HISTORY_MAX_LIMIT,
  shipperHistoryRange,
} from './shipper-read-rules';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Trip states in which a dispatch exception is accepted. */
const DISPATCHABLE_TRIP_STATUSES = ['PUBLISHED', 'IN_PROGRESS'];
const SCOPE_TOKEN = /^[a-f0-9]{64}$/;
const PACKAGE_LABEL = /^[A-Za-z0-9._-]{1,80}$/;

function manifestLabel(
  kind: 'PKG' | 'SEAL',
  tripId: string,
  deliveryId: string,
) {
  return (
    kind +
    '-' +
    createHash('sha256')
      .update(`${kind}:${tripId}:${deliveryId}`)
      .digest('hex')
      .slice(0, 24)
      .toUpperCase()
  );
}

function parseDate(value: string): Date {
  if (
    !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value) ||
    !isISO8601(value, { strict: true })
  ) {
    throw new BadRequestException('Delivery trip date must be YYYY-MM-DD');
  }
  return new Date(value);
}

const MANAGER_MAP_MAX_DAYS = 7;
const CLOSED_MAP_DAYS = 30;

function parseDateRange(
  request: { from: string; to: string },
  maxDays: number,
): { from: Date; to: Date } {
  const from = parseDate(request.from);
  const to = parseDate(request.to);
  const days = (to.getTime() - from.getTime()) / DAY_MS;
  if (days < 0 || days >= maxDays) {
    throw new BadRequestException('Invalid delivery trip date range');
  }
  return { from, to };
}

/**
 * Ring descriptions of a package from the Commerce production context (items ordered by item
 * number, so the position is the number). Without a context only the ids stay, numbered by
 * position. Never price or engraving content.
 */
function describeRings(
  ringItemIds: readonly string[],
  context: GetOrderProductionContextResponse | undefined,
): DispatchManifestRingItem[] {
  const described = new Map(
    (context?.items ?? []).map((item, index) => [
      item.ringItemId,
      {
        itemNo: index + 1,
        targetSize: item.targetSize,
        templateName: item.templateName,
        materialName: item.materialName,
      },
    ]),
  );
  return ringItemIds
    .map((ringItemId, index): DispatchManifestRingItem => {
      const detail = described.get(ringItemId);
      return {
        ringItemId,
        itemNo: detail?.itemNo ?? index + 1,
        ...(detail?.targetSize !== undefined && {
          targetSize: detail.targetSize,
        }),
        ...(detail?.templateName && { templateName: detail.templateName }),
        ...(detail?.materialName && { materialName: detail.materialName }),
      };
    })
    .sort((left, right) => left.itemNo - right.itemNo);
}

@Injectable()
export class DeliveryTripUseCases {
  constructor(
    @Inject(DELIVERY_TRIP_REPOSITORY)
    private readonly trips: DeliveryTripRepository,
    @Inject(DELIVERY_STAFF_AUTHORIZATION)
    private readonly deliveryStaff: DeliveryStaffAuthorization,
    @Inject(ORDER_MILESTONES)
    private readonly orders: OrderMilestones,
    @Inject(DELIVERY_FEASIBILITY) private readonly routes: DeliveryFeasibility,
    private readonly deliveries: DeliveryUseCases,
    private readonly settings: SystemConfigurationReader,
  ) {}

  /**
   * Store Staff view of a dispatchable trip (PUBLISHED or IN_PROGRESS, the states in which
   * REPORT_DISPATCH_EXCEPTION is accepted): each stop with the ring items such a report may
   * name. Ring descriptions come from the Commerce production context when it answers; a
   * Commerce failure only drops the optional fields. Customer contact data is never read.
   */
  async getDispatchManifest(
    request: GetDeliveryDispatchManifestRequest,
  ): Promise<DeliveryDispatchManifest> {
    if (!isUUID(request.tripId))
      throw new BadRequestException('Invalid delivery trip');
    const manifest = await this.trips.getDispatchManifest(
      request.tripId.toLowerCase(),
    );
    if (!DISPATCHABLE_TRIP_STATUSES.includes(manifest.status))
      throw new ConflictException('TRIP_NOT_DISPATCHABLE');
    const orderIds = [...new Set(manifest.stops.map((stop) => stop.orderId))];
    const contexts = new Map(
      (
        await Promise.allSettled(
          orderIds.map(async (orderId) => ({
            orderId,
            context: await this.orders.getProductionContext(orderId),
          })),
        )
      ).flatMap((result) =>
        result.status === 'fulfilled'
          ? [[result.value.orderId, result.value.context] as const]
          : [],
      ),
    );
    return {
      tripId: manifest.tripId,
      status: manifest.status,
      date: manifest.date,
      stops: manifest.stops.map((stop) => ({
        deliveryId: stop.deliveryId,
        sequence: stop.sequence,
        packageCode: stop.packageCode,
        sealCode: stop.sealCode,
        status: stop.status,
        ringItems: describeRings(stop.ringItemIds, contexts.get(stop.orderId)),
      })),
    };
  }

  recordCustody(request: RecordDeliveryCustodyRequest, actorId: string) {
    if (
      !isUUID(request.deliveryId) ||
      !isUUID(request.requestId) ||
      !Number.isInteger(request.expectedRevision) ||
      request.expectedRevision < 1 ||
      !DELIVERY_CUSTODY_ACTIONS.includes(request.action) ||
      !DELIVERY_PACKAGE_CONDITIONS.includes(request.condition) ||
      !PACKAGE_LABEL.test(request.packageCode) ||
      !PACKAGE_LABEL.test(request.sealCode)
    )
      throw new BadRequestException('Invalid delivery package custody action');
    const note = request.note?.trim();
    const report = request.action === 'REPORT_DISPATCH_EXCEPTION';
    const ringIssue =
      request.issueCode === 'RING_MISSING' ||
      request.issueCode === 'RING_DAMAGED';
    const ringItemIds = (request.ringItemIds ?? [])
      .map((id) => id.toLowerCase())
      .sort();
    if (
      ringIssue
        ? !ringItemIds.length ||
          ringItemIds.length > 2 ||
          new Set(ringItemIds).size !== ringItemIds.length ||
          ringItemIds.some((id) => !isUUID(id)) ||
          !report
        : ringItemIds.length > 0
    )
      throw new BadRequestException(
        'Specify the confirmed ring items for a ring exception',
      );
    if (
      report
        ? !request.issueCode ||
          !DELIVERY_DISPATCH_ISSUES.includes(request.issueCode) ||
          !note ||
          note.length > 1000 ||
          !['SHIPPER', 'STORE'].includes(request.reporterScope ?? '')
        : request.issueCode !== undefined ||
          request.note !== undefined ||
          Boolean(request.evidenceBytes?.length)
    )
      throw new BadRequestException('Invalid dispatch exception');
    return this.trips.recordCustody({
      deliveryId: request.deliveryId.toLowerCase(),
      requestId: request.requestId.toLowerCase(),
      action: request.action,
      expectedRevision: request.expectedRevision,
      packageCode: request.packageCode,
      sealCode: request.sealCode,
      condition: request.condition,
      issueCode: request.issueCode,
      ringItemIds,
      note,
      evidenceBytes: request.evidenceBytes,
      evidenceContentType: request.evidenceContentType,
      reporterScope: request.reporterScope,
      actorId,
    });
  }

  actAsShipper(request: ActOnOwnDeliveryTripRequest, actorId: string) {
    const reason = request.reason?.trim();
    if (
      !isUUID(request.tripId) ||
      !isUUID(request.requestId) ||
      !Number.isInteger(request.expectedRevision) ||
      request.expectedRevision < 1 ||
      !SHIPPER_TRIP_ACTIONS.includes(request.action) ||
      (reason?.length ?? 0) > 1000 ||
      (request.action === 'START_TRIP' ? Boolean(reason) : !reason) ||
      (request.delayMinutes !== undefined &&
        (request.action !== 'REPORT_DELAY' ||
          !Number.isInteger(request.delayMinutes) ||
          request.delayMinutes < 1 ||
          request.delayMinutes > 360))
    )
      throw new BadRequestException('Invalid trip action');
    return this.trips.actAsShipper({
      tripId: request.tripId.toLowerCase(),
      requestId: request.requestId.toLowerCase(),
      action: request.action,
      expectedRevision: request.expectedRevision,
      reason,
      delayMinutes: request.delayMinutes,
      actorId,
    });
  }

  previewIncidentResolution(request: PreviewIncidentResolutionRequest) {
    if (!isUUID(request.tripId) || !isUUID(request.incidentId))
      throw new BadRequestException('Invalid incident resolution preview');
    return this.trips.previewIncidentResolution(
      request.tripId.toLowerCase(),
      request.incidentId.toLowerCase(),
    );
  }

  actAsManager(request: ActOnManagedDeliveryTripRequest, actorId: string) {
    const {
      tripId,
      requestId,
      expectedRevision,
      action,
      deliveryId,
      incidentId,
      chooseNewDate,
      expectedScopeToken,
    } = request;
    const reason = request.reason?.trim();
    if (
      !isUUID(tripId) ||
      !isUUID(requestId) ||
      !Number.isInteger(expectedRevision) ||
      expectedRevision < 1 ||
      !MANAGED_DELIVERY_TRIP_ACTIONS.includes(action) ||
      (reason?.length ?? 0) > 1000 ||
      (action === 'RESOLVE_INCIDENT'
        ? !incidentId ||
          !isUUID(incidentId) ||
          !reason ||
          (expectedScopeToken !== undefined &&
            !SCOPE_TOKEN.test(expectedScopeToken))
        : incidentId !== undefined || expectedScopeToken !== undefined) ||
      (action === 'REQUEUE_DELIVERY'
        ? !deliveryId || !isUUID(deliveryId) || !reason
        : deliveryId !== undefined || chooseNewDate !== undefined)
    ) {
      throw new BadRequestException('Invalid delivery trip action');
    }
    return this.trips.actAsManager({
      tripId: tripId.toLowerCase(),
      requestId: requestId.toLowerCase(),
      expectedRevision,
      action,
      deliveryId: deliveryId?.toLowerCase(),
      incidentId: incidentId?.toLowerCase(),
      expectedScopeToken,
      chooseNewDate,
      reason,
      actorId,
    });
  }

  async publish(request: DeliveryTripRevisionRequest, actorId: string) {
    if (
      !isUUID(request.tripId) ||
      !isUUID(request.requestId) ||
      !Number.isInteger(request.expectedRevision) ||
      request.expectedRevision < 1
    )
      throw new BadRequestException(
        'Invalid delivery trip publication request',
      );
    const tripId = request.tripId.toLowerCase();
    const { trip, orderIds } = await this.trips.getPublicationContext(tripId);
    const verifiedOrders = new Map<
      string,
      { ownerIdentityId: string; finalConfirmationId: string }
    >();
    if (trip.status === 'DRAFT') {
      if (trip.revision !== request.expectedRevision || !orderIds.length)
        throw new ConflictException(
          'The delivery manifest is missing or has changed',
        );
      // 04b (decision 10/12/2026): fail fast before the Commerce checks; the repository checks
      // again under the trip lock.
      if (isWindowResponseOpen(trip.date, new Date()))
        throw new ConflictException(
          `${TRIP_PUBLISH_BEFORE_RESPONSE_DEADLINE}:${windowResponseDeadline(trip.date).toISOString()}`,
        );
      await this.deliveryStaff.requireEligible(trip.shipperId);
      const orders = await Promise.all(
        orderIds.map((id) => this.orders.getContext(id)),
      );
      for (const order of orders) {
        if (
          order.fulfillmentMode !== 'DELIVERY' ||
          order.status !== 'READY_FOR_HANDOVER' ||
          !order.finalPaymentSatisfied ||
          !order.invoiceIssued ||
          order.pickupBlocked ||
          !order.ownerIdentityId ||
          !order.finalConfirmationId
        )
          throw new ConflictException(
            'All manifest orders need confirmed payment and invoice',
          );
        verifiedOrders.set(order.orderId, {
          ownerIdentityId: order.ownerIdentityId,
          finalConfirmationId: order.finalConfirmationId,
        });
      }
    }
    return this.trips.publish({
      tripId,
      requestId: request.requestId.toLowerCase(),
      expectedRevision: request.expectedRevision,
      actorId,
      verifiedOrders,
    });
  }

  close(request: DeliveryTripRevisionRequest, actorId: string) {
    if (
      !isUUID(request.tripId) ||
      !isUUID(request.requestId) ||
      !Number.isInteger(request.expectedRevision) ||
      request.expectedRevision < 1
    )
      throw new BadRequestException('Invalid delivery trip close request');
    return this.trips.close({
      tripId: request.tripId.toLowerCase(),
      requestId: request.requestId.toLowerCase(),
      expectedRevision: request.expectedRevision,
      actorId,
    });
  }

  /**
   * 2026-12-11 (Kiệt): a courier absent at short notice. The trip keeps its stops, windows and
   * customer answers; the new courier must pass the trip creation check.
   */
  async reassignShipper(
    request: ReassignDeliveryTripShipperRequest,
    actorId: string,
  ) {
    const reason = request.reason?.trim();
    if (
      !isUUID(request.tripId) ||
      !isUUID(request.requestId) ||
      !isUUID(request.shipperId) ||
      !Number.isInteger(request.expectedRevision) ||
      request.expectedRevision < 1 ||
      (reason?.length ?? 0) > 1000
    )
      throw new BadRequestException('Invalid delivery trip reassignment');
    const shipperId = request.shipperId.toLowerCase();
    await this.deliveryStaff.requireEligible(shipperId);
    return this.trips.reassignShipper({
      tripId: request.tripId.toLowerCase(),
      requestId: request.requestId.toLowerCase(),
      expectedRevision: request.expectedRevision,
      actorId,
      shipperId,
      reason,
    });
  }

  cancel(request: DeliveryTripRevisionRequest, actorId: string) {
    const reason = request.reason?.trim();
    if (
      !isUUID(request.tripId) ||
      !isUUID(request.requestId) ||
      !Number.isInteger(request.expectedRevision) ||
      request.expectedRevision < 1 ||
      (reason?.length ?? 0) > 1000
    )
      throw new BadRequestException(
        'Invalid delivery trip cancellation request',
      );
    return this.trips.cancel({
      tripId: request.tripId.toLowerCase(),
      requestId: request.requestId.toLowerCase(),
      expectedRevision: request.expectedRevision,
      actorId,
      reason,
    });
  }

  /** D-R1: the shipper's trips and open deliveries from one database snapshot. */
  async getOwnDashboard(
    request: GetOwnDeliveryDashboardRequest,
    shipperId: string,
  ): Promise<OwnDeliveryDashboard> {
    if (request.status !== undefined && request.status !== 'ASSIGNED') {
      throw new BadRequestException('Invalid assigned delivery status');
    }
    const { from, to } = parseDateRange(request, 7);
    const dashboard = await this.trips.getShipperDashboard({
      from,
      to,
      shipperId,
      assignedOnly: request.status === 'ASSIGNED',
    });
    return this.withOrderNumbers(
      await this.withPlannedDeparture(await this.withShipperMap(dashboard)),
    );
  }

  /**
   * DEL-BE-04: when each trip is planned to leave, from the configured ROUTE_DEPARTURE_TIME
   * (Vietnam time). The value follows the current setting; a settings failure leaves it out.
   */
  private async withPlannedDeparture(
    dashboard: OwnDeliveryDashboard,
  ): Promise<OwnDeliveryDashboard> {
    if (!dashboard.trips?.length) return dashboard;
    const time = await this.settings
      .get()
      .then(({ ROUTE_DEPARTURE_TIME }) => ROUTE_DEPARTURE_TIME)
      .catch(() => undefined);
    if (!time || !/^\d{2}:\d{2}$/.test(time)) return dashboard;
    return {
      ...dashboard,
      trips: dashboard.trips.map((trip) => ({
        ...trip,
        plannedDepartureAt: new Date(
          `${trip.date}T${time}:00+07:00`,
        ).toISOString(),
      })),
    };
  }

  /**
   * D-GAP-02: business order numbers in one Commerce call. A Commerce failure keeps the read
   * and only leaves `orderNo` out.
   */
  private async orderNumbers(
    orderIds: readonly string[],
  ): Promise<Map<string, string>> {
    if (!orderIds.length) return new Map();
    return this.orders
      .getOrderNumbers([...new Set(orderIds)])
      .catch(() => new Map<string, string>());
  }

  private async withOrderNumbers(
    dashboard: OwnDeliveryDashboard,
  ): Promise<OwnDeliveryDashboard> {
    const numbers = await this.orderNumbers([
      ...(dashboard.deliveries ?? []).map(({ summary }) => summary.orderId),
      ...(dashboard.trips ?? []).flatMap(({ stops }) =>
        (stops ?? []).flatMap(({ orderId }) => (orderId ? [orderId] : [])),
      ),
    ]);
    if (!numbers.size) return dashboard;
    return {
      ...dashboard,
      ...(dashboard.deliveries && {
        deliveries: dashboard.deliveries.map((delivery) => {
          const orderNo = numbers.get(delivery.summary.orderId);
          return orderNo
            ? { ...delivery, summary: { ...delivery.summary, orderNo } }
            : delivery;
        }),
      }),
      ...(dashboard.trips && {
        trips: dashboard.trips.map((trip) => ({
          ...trip,
          ...(trip.stops && {
            stops: trip.stops.map((stop) => {
              const orderNo = stop.orderId && numbers.get(stop.orderId);
              return orderNo ? { ...stop, orderNo } : stop;
            }),
          }),
        })),
      }),
    };
  }

  /**
   * SHIP-MAP (docs/plans/active/shipper-store-and-stop-coordinates.md): the Store, the pinned
   * point of each stop and the road route of every trip still open. A CLOSED or CANCELLED trip
   * shows no customer point (D3, same rule as the hidden recipient data). The map is optional:
   * a missing point or an OSRM failure only leaves the field out.
   */
  private async withShipperMap(
    dashboard: OwnDeliveryDashboard,
  ): Promise<OwnDeliveryDashboard> {
    const { trips, store } = await this.withTripMap(dashboard.trips ?? []);
    return { ...dashboard, trips, ...(store ? { store } : {}) };
  }

  /**
   * SHIP-MAP for a list of trips (shipper dashboard, and the Manager list with includeMap):
   * stop locations of open trips and their road route, cached per revision and points.
   */
  private async withTripMap(
    trips: readonly DeliveryTripSummary[],
    closedSince?: string,
  ) {
    const store = this.routes.store();
    const open = trips.filter(
      ({ status, date }) =>
        (status !== 'CLOSED' && status !== 'CANCELLED') ||
        (status === 'CLOSED' &&
          closedSince !== undefined &&
          date >= closedSince),
    );
    const points = await this.trips.findDeliveryPoints(
      open.flatMap(({ stops }) => (stops ?? []).map((s) => s.deliveryId)),
    );
    const mapped = await Promise.all(
      trips.map(async (trip) => {
        if (!open.includes(trip)) return trip;
        const stops = (trip.stops ?? []).map((stop) => {
          const point = points.get(stop.deliveryId);
          return point ? { ...stop, location: { ...point } } : stop;
        });
        const ordered = [...stops]
          .sort((a, b) => a.sequence - b.sequence)
          .flatMap(({ location }) => (location ? [location] : []));
        // DEL-BE-06: the cache key carries the points, so a changed pin never reuses an old route.
        const key = [
          trip.tripId,
          trip.revision,
          ...ordered.map(
            ({ latitude, longitude }) => `${latitude},${longitude}`,
          ),
        ].join(':');
        const route = ordered.length
          ? await this.routes.route(key, ordered)
          : undefined;
        const missingStopCount = stops.length - ordered.length;
        const routeGeometry = route && {
          ...route,
          complete: missingStopCount === 0,
          missingStopCount,
        };
        return { ...trip, stops, ...(routeGeometry ? { routeGeometry } : {}) };
      }),
    );
    return { trips: mapped, store };
  }

  /**
   * M7 R3 / Plan C: one delivery of the signed-in shipper; 404 when it is not assigned to them.
   * D-RING ring descriptions and the D-B1 fulfillment mode change come from Commerce; a
   * Commerce failure keeps the read: rings keep only their ids and numbers, and the mode change
   * is reported UNKNOWN.
   */
  async getOwnDelivery(
    request: GetOwnDeliveryRequest,
    shipperId: string,
  ): Promise<OwnDeliveryDetail> {
    if (!isUUID(request.deliveryId))
      throw new BadRequestException('Invalid delivery ID');
    const record = await this.trips.getShipperDelivery(
      request.deliveryId.toLowerCase(),
      shipperId,
    );
    if (!record) throw new NotFoundException('Delivery not found');
    const { ringItemIds, handoverChecks, ...detail } = record;
    const orderId = detail.delivery.orderId;
    // SHIP-MAP D3: no customer point once the recipient data is hidden.
    const point = detail.delivery.piiHidden
      ? undefined
      : (await this.trips.findDeliveryPoints([detail.delivery.deliveryId])).get(
          detail.delivery.deliveryId,
        );
    const store = this.routes.store();
    const [production, order] = await Promise.allSettled([
      ringItemIds.length
        ? this.orders.getProductionContext(orderId)
        : Promise.resolve(undefined),
      this.orders.getContext(orderId),
    ]);
    const change: OwnDeliveryFulfillmentModeChange | undefined =
      order.status === 'fulfilled'
        ? order.value.fulfillmentModeChange
        : undefined;
    const orderNo =
      order.status === 'fulfilled' ? order.value.orderNumber : undefined;
    // DEL-BE-01: Operations reasons plus the order checks; UNKNOWN when Commerce failed.
    const orderFacts = order.status === 'fulfilled' ? order.value : undefined;
    const eligibility = handoverChecks && {
      verifyEligibility: withOrderReadiness(
        handoverChecks.verify,
        orderFacts,
        false,
      ),
      completeEligibility: withOrderReadiness(
        handoverChecks.complete,
        orderFacts,
        true,
      ),
    };
    return {
      ...detail,
      delivery: {
        ...detail.delivery,
        ...(point && { location: { ...point } }),
        ...(orderNo && { orderNo }),
        ...eligibility,
      },
      ...(store ? { store } : {}),
      rings: describeRings(
        ringItemIds,
        production.status === 'fulfilled' ? production.value : undefined,
      ).map((ring) => ({
        ringItemId: ring.ringItemId,
        itemNo: ring.itemNo,
        ...(ring.materialName && { materialName: ring.materialName }),
        ...(ring.targetSize !== undefined && { size: ring.targetSize }),
        ...(ring.templateName && { templateName: ring.templateName }),
      })),
      ...(change && {
        fulfillmentModeChange: {
          originalMode: change.originalMode,
          changedAt: change.changedAt,
          reason: change.reason,
        },
      }),
      fulfillmentModeChangeStatus:
        order.status === 'fulfilled' ? 'KNOWN' : 'UNKNOWN',
    };
  }

  /**
   * D-R3: the shipper's own trips of the last 30 days (Vietnam dates), newest first, paginated.
   * Read only; never customer name, phone or detailed address.
   */
  async listOwnHistory(
    request: ListOwnDeliveryHistoryRequest,
    shipperId: string,
  ): Promise<ListOwnDeliveryHistoryResponse> {
    const range = shipperHistoryRange(
      request.from || undefined,
      request.to || undefined,
      new Date(),
    );
    const page = request.page || 1;
    const limit = request.limit || 20;
    if (
      !range ||
      !Number.isInteger(page) ||
      page < 1 ||
      page > 10_000 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > SHIPPER_HISTORY_MAX_LIMIT
    )
      throw new BadRequestException('Invalid delivery history range');
    const { trips, total } = await this.trips.listShipperHistory({
      shipperId,
      from: new Date(range.from),
      to: new Date(range.to),
      page,
      limit,
    });
    const numbers = await this.orderNumbers(
      (trips ?? []).flatMap(({ stops }) =>
        (stops ?? []).map(({ orderId }) => orderId),
      ),
    );
    return {
      trips: numbers.size
        ? trips?.map((trip) => ({
            ...trip,
            ...(trip.stops && {
              stops: trip.stops.map((stop) => {
                const orderNo = numbers.get(stop.orderId);
                return orderNo ? { ...stop, orderNo } : stop;
              }),
            }),
          }))
        : trips,
      total,
      from: range.from,
      to: range.to,
    };
  }

  async list(
    request: ListDeliveryTripsRequest,
    shipperId?: string,
  ): Promise<ListDeliveryTripsResponse> {
    if (shipperId || !request.includeMap)
      return this.listTrips(request, shipperId);
    // Manager planning map (2026-12-11): routes only on request, for at most 7 days.
    parseDateRange(request, MANAGER_MAP_MAX_DAYS);
    const { trips = [] } = await this.listTrips(request);
    // Delivered routes (2026-12-11, Kiệt): CLOSED trips of the last 30 days, Manager only.
    const closedSince = request.includeClosedMap
      ? new Date(Date.now() + 7 * 60 * 60_000 - CLOSED_MAP_DAYS * DAY_MS)
          .toISOString()
          .slice(0, 10)
      : undefined;
    const mapped = await this.withTripMap(trips, closedSince);
    return {
      trips: mapped.trips,
      ...(mapped.store ? { store: mapped.store } : {}),
    };
  }

  private async listTrips(
    request: ListDeliveryTripsRequest,
    shipperId?: string,
  ): Promise<ListDeliveryTripsResponse> {
    const { from, to } = parseDateRange(request, shipperId ? 7 : 31);
    const trips = await this.trips.list(from, to, shipperId);
    if (shipperId) return { trips };
    const planningDate = new Date(Date.now() + 7 * 60 * 60_000 + 2 * DAY_MS)
      .toISOString()
      .slice(0, 10);
    const draft = trips.filter(
      (trip) => trip.date === planningDate && trip.status === 'DRAFT',
    );
    if (!draft.length) return { trips };
    const { candidates, missingPinOrderIds } =
      await this.trips.getPreviewCandidates(new Date(planningDate));
    if (!candidates.length && !missingPinOrderIds.length) return { trips };
    try {
      const plan = candidates.length
        ? await this.routes.plan(
            candidates.map(({ point }) => point),
            draft.map(({ capacity }) => capacity),
          )
        : {
            routes: draft.map(() => [] as number[]),
            unplanned: [] as number[],
            unplannedReasons: [] as ('CAPACITY' | 'TIME_WINDOW' | 'NO_ROUTE')[],
            arrivalSeconds: [] as number[],
          };
      // Plan A1: trips leave at ROUTE_DEPARTURE_TIME (Vietnam time).
      const { ROUTE_DEPARTURE_TIME } = await this.settings.get();
      const departure = Date.parse(
        planningDate + 'T' + ROUTE_DEPARTURE_TIME + ':00+07:00',
      );
      const unplanned = [
        ...plan.unplanned.map((index, position) => ({
          orderId: candidates[index].orderId,
          reason: plan.unplannedReasons[position],
        })),
        ...missingPinOrderIds.map((orderId) => ({
          orderId,
          reason: 'MISSING_PIN' as const,
        })),
      ];
      const computedAt = new Date().toISOString();
      draft.forEach((trip, index) => {
        trip.preview = {
          status: 'AVAILABLE',
          unplannedOrderIds: unplanned.map(({ orderId }) => orderId),
          unplanned,
          computedAt,
          stops: plan.routes[index].map((candidate, sequence) => ({
            orderId: candidates[candidate].orderId,
            sequence: sequence + 1,
            estimatedArrivalAt: new Date(
              departure + plan.arrivalSeconds[candidate] * 1000,
            ).toISOString(),
          })),
        };
      });
    } catch (error: unknown) {
      if (!(error instanceof ServiceUnavailableException)) throw error;
      for (const trip of draft)
        trip.preview = {
          status: 'UNAVAILABLE',
          stops: [],
          unplannedOrderIds: [],
          unplanned: [],
          computedAt: new Date().toISOString(),
        };
    }
    return { trips };
  }

  async setDraft(request: SetDraftDeliveryTripRequest, actorId: string) {
    const date = parseDate(request.date);
    if (
      !isUUID(request.requestId) ||
      !isUUID(request.shipperId) ||
      !Number.isInteger(request.capacity) ||
      request.capacity < 2 ||
      request.capacity > 5 ||
      (request.expectedRevision !== undefined &&
        (!Number.isInteger(request.expectedRevision) ||
          request.expectedRevision < 1))
    ) {
      throw new BadRequestException('Invalid delivery trip configuration');
    }
    const shipperId = request.shipperId.toLowerCase();
    await this.deliveryStaff.requireEligible(shipperId);
    return this.trips.setDraft({
      requestId: request.requestId.toLowerCase(),
      shipperId,
      date,
      capacity: request.capacity,
      expectedRevision: request.expectedRevision,
      actorId,
    });
  }

  async setManifest(request: SetDeliveryTripManifestRequest, actorId: string) {
    let stops = request.stops ?? [];
    if (
      !isUUID(request.tripId) ||
      !isUUID(request.requestId) ||
      !Number.isInteger(request.expectedRevision) ||
      request.expectedRevision < 1 ||
      stops.length > 5 ||
      stops.some(
        (stop) =>
          !isUUID(stop.deliveryId) ||
          (stop.packageCode !== undefined &&
            !PACKAGE_LABEL.test(stop.packageCode)) ||
          (stop.sealCode !== undefined && !PACKAGE_LABEL.test(stop.sealCode)),
      )
    ) {
      throw new BadRequestException('Invalid delivery trip manifest');
    }
    const tripId = request.tripId.toLowerCase();
    if (request.automatic) {
      if (stops.length)
        throw new BadRequestException(
          'Automatic planning selects packages on the server',
        );
      stops = await this.automaticStops(tripId, request, actorId);
    }
    const normalized = stops.map((stop) => {
      const deliveryId = stop.deliveryId.toLowerCase();
      return {
        deliveryId,
        packageCode:
          stop.packageCode ?? manifestLabel('PKG', tripId, deliveryId),
        sealCode: stop.sealCode ?? manifestLabel('SEAL', tripId, deliveryId),
      };
    });
    if (
      new Set(normalized.map((stop) => stop.deliveryId)).size !==
        stops.length ||
      new Set(normalized.map((stop) => stop.packageCode)).size !==
        stops.length ||
      new Set(normalized.map((stop) => stop.sealCode)).size !== stops.length
    ) {
      throw new BadRequestException(
        'A trip manifest cannot repeat a delivery, package or seal',
      );
    }
    return this.trips.setManifest({
      tripId,
      requestId: request.requestId.toLowerCase(),
      expectedRevision: request.expectedRevision,
      actorId,
      stops: normalized,
      automatic: request.automatic,
    });
  }

  private async automaticStops(
    tripId: string,
    request: SetDeliveryTripManifestRequest,
    actorId: string,
  ) {
    const { trip } = await this.trips.getPublicationContext(tripId);
    const currentStops = trip.stops ?? [];
    if (trip.revision !== request.expectedRevision) {
      if (trip.revision === request.expectedRevision + 1 && currentStops.length)
        return currentStops;
      throw new ConflictException('Delivery manifest changed');
    }
    if (trip.status !== 'DRAFT' || currentStops.length)
      throw new ConflictException('Automatic planning requires an empty draft');
    await this.deliveryStaff.requireEligible(trip.shipperId);
    const { roster, candidates } =
      await this.trips.getAutomaticTripPlanInput(tripId);
    const routeIndex = roster.findIndex((draft) => draft.tripId === tripId);
    if (routeIndex < 0 || !candidates.length)
      throw new ConflictException(
        'There are no verified deliveries to plan for this trip',
      );
    const contexts = await Promise.all(
      candidates.map((candidate) => this.orders.getContext(candidate.orderId)),
    );
    const eligible = candidates.filter((_, i) => {
      const context = contexts[i];
      return (
        context.fulfillmentMode === 'DELIVERY' &&
        context.status === 'READY_FOR_HANDOVER' &&
        !context.pickupBlocked &&
        context.finalPaymentSatisfied &&
        context.invoiceIssued
      );
    });
    if (!eligible.length)
      throw new ConflictException('There are no invoiced deliveries to plan');
    const planning = await this.routes.plan(
      eligible.map(({ point }) => point),
      roster.map(({ capacity }) => capacity),
    );
    return Promise.all(
      planning.routes[routeIndex].map(async (index) => {
        const candidate = eligible[index];
        const { deliveryId } = candidate.deliveryId
          ? candidate
          : await this.deliveries.create(
              { actor: request.actor, orderId: candidate.orderId },
              actorId,
            );
        if (!deliveryId)
          throw new ConflictException('A planned delivery could not be opened');
        return { deliveryId };
      }),
    );
  }
}
