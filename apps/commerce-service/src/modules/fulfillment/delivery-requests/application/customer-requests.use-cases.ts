import { Inject, Injectable } from '@nestjs/common';
import {
  DELIVERY_REASONS,
  DELIVERY_REQUEST_REASONS,
  DELIVERY_REQUEST_TYPES,
  ORDER_REASONS,
  type DeliveryProposalRespondRequest,
  type DeliveryRequest,
  type DeliveryRequestCreateRequest,
  type OwnDeliveryRequestRequest,
} from '@app/contracts';
import { requireBuyer } from '../../../shared/buyer';
import { DeliveryNotices } from '../../../shared/deliveries/delivery-notices';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import { StaffDirectory } from '../../../shared/iam-grpc/staff-directory';
import {
  OPEN_BALANCES,
  type OpenBalances,
} from '../../../shared/orders/open-balances.port';
import { Refusal } from '../../../shared/refusal';
import { DrivingTimes } from '../../../shared/roads/driving-times';
import { readDeliveryRules } from '../../delivery-booking/application/delivery-rules';
import { refused, requireId } from '../../shared/application/fulfillment-input';
import {
  CUSTOMER_REQUEST_REPOSITORY,
  type AcceptedDay,
  type CustomerRequestRepository,
  type OwnRequest,
} from './customer-request.repository';
import { FarAddresses } from './far-addresses';
import { readAskedAddress, readText } from './request-input';
import { RequestNotices } from './request-notices';
import { answerRequest } from './request-refusals';

/** The day or the QR can change while others are asked: then everything is looked at again. */
const TRIES = 3;
const OTHER_AMOUNT = 'Khách nhận lịch giao cửa hàng đề xuất';

const { DATA_INVALID, NOT_FOUND } = DELIVERY_REQUEST_REASONS;

/** A customer asks for more than the free days: for today (FUL-15), or for the help of the store (FUL-04). */
@Injectable()
export class CustomerRequestsUseCases {
  constructor(
    @Inject(CUSTOMER_REQUEST_REPOSITORY)
    private readonly requests: CustomerRequestRepository,
    private readonly settings: PlatformSettings,
    private readonly staff: StaffDirectory,
    private readonly addresses: FarAddresses,
    private readonly drivingTimes: DrivingTimes,
    @Inject(OPEN_BALANCES) private readonly balances: OpenBalances,
    private readonly notices: RequestNotices,
    private readonly deliveryNotices: DeliveryNotices,
  ) {}

  async create(
    { actor, orderId, requestType, ...asked }: DeliveryRequestCreateRequest,
    clock = () => new Date(),
  ): Promise<DeliveryRequest> {
    const { customerId } = requireBuyer(actor);
    if (!DELIVERY_REQUEST_TYPES.includes(requestType)) {
      const types = DELIVERY_REQUEST_TYPES.join(', ');
      throw refused('requestType', `phải là ${types}`, DATA_INVALID);
    }
    const customerNote = readText('customerNote', asked.customerNote);
    const address = readAskedAddress(asked.deliveryAddress);
    if (requestType === 'SUPPORT' && !customerNote) {
      throw refused('customerNote', 'cần được ghi rõ', DATA_INVALID);
    }
    if (requestType === 'SAME_DAY' && address) {
      throw refused('deliveryAddress', 'chỉ dùng cho SUPPORT', DATA_INVALID);
    }
    return answerRequest(async () => {
      const id = requireId(orderId, ORDER_REASONS.NOT_FOUND);
      // Nobody asks VietMap with an order of somebody else.
      if (!(await this.requests.isOwn(id, customerId))) {
        throw new Refusal(ORDER_REASONS.NOT_FOUND);
      }
      const [rules, sameDayCutoffTime, shipperUserIds] = await Promise.all([
        readDeliveryRules(this.settings),
        this.settings.get('delivery_same_day_cutoff_time'),
        requestType === 'SAME_DAY'
          ? this.staff.activeUserIds('DELIVERY_STAFF')
          : [],
        address && this.addresses.require(address),
      ]);
      const { request, order, isNew } = await this.requests.create({
        orderId: id,
        customerId,
        requestType,
        customerNote,
        address,
        rules,
        sameDayRules: { sameDayCutoffTime, holidays: rules.holidays },
        shipperUserIds,
        clock,
      });
      if (isNew) this.notices.received(order, request);
      return request;
    });
  }

  async cancel(
    request: OwnDeliveryRequestRequest,
    clock = () => new Date(),
  ): Promise<DeliveryRequest> {
    const { customerId } = requireBuyer(request.actor);
    return answerRequest(() =>
      this.requests.withdraw(ownOf(request, customerId, clock)),
    );
  }

  async respond(
    { accept, ...request }: DeliveryProposalRespondRequest,
    clock = () => new Date(),
  ): Promise<DeliveryRequest> {
    const { customerId } = requireBuyer(request.actor);
    return answerRequest(async () => {
      const own = ownOf(request, customerId, clock);
      if (!accept) return this.requests.decline(own);
      const accepted = await this.accept(own);
      if (accepted.refusal) throw new Refusal(accepted.refusal);
      const { booked, order } = accepted;
      if (booked) this.deliveryNotices.booked(order, booked);
      return accepted.request;
    });
  }

  /** Everything outside the database is asked before the locks, so nobody waits for OSRM, IAM or PayOS. */
  private async accept(own: OwnRequest): Promise<AcceptedDay> {
    const [rules, shipperUserIds] = await Promise.all([
      readDeliveryRules(this.settings),
      this.staff.activeUserIds('DELIVERY_STAFF'),
    ]);
    for (let tries = 0; tries < TRIES; tries += 1) {
      const { points = [], openBalance } =
        (await this.requests.offer(own)) ?? {};
      const roads = await this.drivingTimes.within([points]);
      if (openBalance) {
        // Its amount is of the old fee, so nobody may pay it any more (ORD-17).
        const end = await this.balances.close(
          openBalance,
          OTHER_AMOUNT,
          own.clock(),
        );
        if (end === 'PAID') {
          throw new Refusal(DELIVERY_REQUEST_REASONS.ALREADY_PAID);
        }
      }
      const accepted = await this.requests.accept({
        ...own,
        rules,
        shipperUserIds,
        roads,
      });
      if (accepted) return accepted;
    }
    throw new Refusal(DELIVERY_REASONS.TRY_AGAIN);
  }
}

function ownOf(
  { orderId, requestId }: OwnDeliveryRequestRequest,
  customerId: string,
  clock: () => Date,
): OwnRequest {
  return {
    orderId: requireId(orderId, NOT_FOUND),
    requestId: requireId(requestId, NOT_FOUND),
    customerId,
    clock,
  };
}
