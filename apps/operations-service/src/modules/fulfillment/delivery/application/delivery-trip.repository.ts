import type {
  ActOnOwnDeliveryTripRequest,
  ActOnManagedDeliveryTripRequest,
  DeliveryCustodyResponse,
  DeliveryManifestStop,
  DeliveryTripSummary,
  IncidentResolutionPreview,
  OwnDeliveryDashboard,
  OwnDeliveryDetail,
  OwnDeliveryHistoryTrip,
  RecordDeliveryCustodyRequest,
} from '@app/contracts';
import type { DeliveryPoint } from '../../appointments/application/delivery-feasibility.port';
import type { HandoverChecks } from './shipper-eligibility';

export const DELIVERY_TRIP_REPOSITORY = Symbol('DELIVERY_TRIP_REPOSITORY');

/** M7 R1: a requestId already applied with other data (HTTP 409, same code for every command). */
export const REQUEST_ID_IN_USE = 'REQUEST_ID_IN_USE';

export interface DraftDeliveryTrip {
  readonly requestId: string;
  readonly date: Date;
  readonly shipperId: string;
  readonly capacity: number;
  readonly expectedRevision?: number;
  readonly actorId: string;
}

/** The stops of a trip with the ring items a dispatch exception may name (raw ids only). */
export interface DispatchManifestRecord {
  readonly tripId: string;
  readonly date: string;
  readonly status: string;
  readonly stops: readonly {
    readonly deliveryId: string;
    readonly orderId: string;
    readonly sequence: number;
    readonly packageCode: string;
    readonly sealCode: string;
    readonly status: string;
    /** Ring items of the order's active design lock, ordered by ring item id. */
    readonly ringItemIds: readonly string[];
  }[];
}

export interface ShipperDashboardQuery {
  readonly from: Date;
  readonly to: Date;
  readonly shipperId: string;
  /** Same filter as listAssigned: ASSIGNED deliveries only. */
  readonly assignedOnly: boolean;
}

/**
 * M7 R3 / Plan C: one delivery as its assigned shipper sees it, before the Commerce facts (ring
 * descriptions, fulfillment mode change) are added by the use case.
 */
export interface ShipperDeliveryRecord extends Omit<
  OwnDeliveryDetail,
  'rings' | 'fulfillmentModeChange' | 'fulfillmentModeChangeStatus'
> {
  /** Ring items of the order's active design lock, ordered by ring item id. */
  readonly ringItemIds: readonly string[];
  /** DEL-BE-01: Operations reasons for the QR and handover actions; trip still open only. */
  readonly handoverChecks?: HandoverChecks;
}

export interface ShipperHistoryQuery {
  readonly shipperId: string;
  /** Vietnam dates, inclusive. */
  readonly from: Date;
  readonly to: Date;
  readonly page: number;
  readonly limit: number;
}

export interface DeliveryTripRepository {
  /** Throws NotFoundException for an unknown trip. */
  getDispatchManifest(tripId: string): Promise<DispatchManifestRecord>;
  getPreviewCandidates(date: Date): Promise<{
    candidates: readonly { orderId: string; point: DeliveryPoint }[];
    /** Scheduled orders whose appointment has no valid pin. */
    missingPinOrderIds: readonly string[];
  }>;
  getAutomaticTripPlanInput(tripId: string): Promise<AutomaticTripPlanInput>;
  list(
    from: Date,
    to: Date,
    shipperId?: string,
  ): Promise<DeliveryTripSummary[]>;
  /** The shipper's trips (no DRAFT) and open deliveries read in one snapshot. */
  getShipperDashboard(
    input: ShipperDashboardQuery,
  ): Promise<OwnDeliveryDashboard>;
  setDraft(input: DraftDeliveryTrip): Promise<DeliveryTripSummary>;
  setManifest(input: SetDraftTripManifest): Promise<DeliveryTripSummary>;
  getPublicationContext(
    tripId: string,
  ): Promise<DeliveryTripPublicationContext>;
  publish(input: QualifiedDeliveryTrip): Promise<DeliveryTripSummary>;
  close(input: PublishDeliveryTrip): Promise<DeliveryTripSummary>;
  cancel(
    input: PublishDeliveryTrip & { reason?: string },
  ): Promise<DeliveryTripSummary>;
  /** Gives the trip to another (already verified eligible) courier. */
  reassignShipper(
    input: PublishDeliveryTrip & { shipperId: string; reason?: string },
  ): Promise<DeliveryTripSummary>;
  recordCustody(input: RecordDeliveryCustody): Promise<DeliveryCustodyResponse>;
  actAsManager(input: ManagedDeliveryTrip): Promise<DeliveryTripSummary>;
  /** Read-only: what RESOLVE_INCIDENT would change right now. */
  previewIncidentResolution(
    tripId: string,
    incidentId: string,
  ): Promise<IncidentResolutionPreview>;
  actAsShipper(input: ActAsShipper): Promise<DeliveryTripSummary>;
  /**
   * M7 R3: one delivery as its currently assigned shipper sees it; undefined when it is not
   * assigned to them (or is a claim delivery, or sits on a DRAFT or CANCELLED trip).
   */
  getShipperDelivery(
    deliveryId: string,
    shipperId: string,
  ): Promise<ShipperDeliveryRecord | undefined>;
  /**
   * SHIP-MAP / DEL-BE-06: the point the customer pinned for each delivery, from the newest
   * not-cancelled DELIVERY appointment booked for that attempt, else the attempt's own address
   * snapshot. Never from another attempt's booking. Deliveries without one are left out.
   */
  findDeliveryPoints(
    deliveryIds: readonly string[],
  ): Promise<Map<string, DeliveryPoint>>;
  /** D-R3: the shipper's own published trips in the range, newest first, without customer data. */
  listShipperHistory(
    input: ShipperHistoryQuery,
  ): Promise<{ trips: OwnDeliveryHistoryTrip[]; total: number }>;
}

export interface AutomaticTripPlanInput {
  readonly roster: readonly { tripId: string; capacity: number }[];
  readonly candidates: readonly {
    orderId: string;
    point: DeliveryPoint;
    deliveryId?: string;
  }[];
}

export interface RecordDeliveryCustody extends Omit<
  RecordDeliveryCustodyRequest,
  'actor'
> {
  readonly actorId: string;
}

export interface ActAsShipper extends Omit<
  ActOnOwnDeliveryTripRequest,
  'actor'
> {
  readonly actorId: string;
}

export interface DeliveryTripPublicationContext {
  readonly trip: DeliveryTripSummary;
  readonly orderIds: readonly string[];
}

export interface PublishDeliveryTrip {
  readonly tripId: string;
  readonly requestId: string;
  readonly expectedRevision: number;
  readonly actorId: string;
}

export interface QualifiedDeliveryTrip extends PublishDeliveryTrip {
  readonly verifiedOrders?: ReadonlyMap<
    string,
    { ownerIdentityId: string; finalConfirmationId: string }
  >;
}

export interface SetDraftTripManifest {
  readonly tripId: string;
  readonly requestId: string;
  readonly expectedRevision: number;
  readonly actorId: string;
  readonly stops: readonly DeliveryManifestStop[];
  readonly automatic?: boolean;
}

export interface ManagedDeliveryTrip extends Omit<
  ActOnManagedDeliveryTripRequest,
  'actor'
> {
  readonly actorId: string;
}
