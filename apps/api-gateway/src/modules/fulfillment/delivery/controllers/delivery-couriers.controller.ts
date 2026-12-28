import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { IamGrpcClient } from '../../../iam/clients/iam-grpc.client';
import { DeliveryGrpcClient } from '../../clients/delivery-grpc.client';
import { ApiListDeliveryCouriers } from '../docs/delivery-trip.swagger';
import type {
  DeliveryCourierDto,
  DeliveryCouriersDto,
} from '../dto/delivery-couriers.dto';
import { ListDeliveryCouriersQueryDto } from '../dto/delivery-couriers.dto';

const COURIER_ROLE = 'DELIVERY_STAFF';
const COURIER_LIMIT = 100;

/**
 * Courier picker of the trip form (2026-12-11, Kiệt). Gateway orchestration: IAM lists the
 * DELIVERY_STAFF accounts and their authorization, Operations lists the trips of that date. The
 * eligibility rule is the one Operations applies when a trip is created; Operations still checks
 * it again on every write.
 */
@ApiTags('fulfillment-delivery')
@Controller('admin/fulfillment/couriers')
export class DeliveryCouriersController {
  constructor(
    private readonly iam: IamGrpcClient,
    private readonly deliveries: DeliveryGrpcClient,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.DELIVERY_ASSIGN)
  @ApiListDeliveryCouriers()
  async list(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: ListDeliveryCouriersQueryDto,
  ): Promise<DeliveryCouriersDto> {
    const [{ users }, { trips = [] }] = await Promise.all([
      this.iam.listUsers({
        pagination: { page: 1, limit: COURIER_LIMIT },
        status: 'ACTIVE',
        roleCode: COURIER_ROLE,
      }),
      this.deliveries.listTrips({
        actor: toVerifiedActor(user),
        from: query.date,
        to: query.date,
      }),
    ]);
    const tripOf = new Map(
      trips
        .filter((trip) => trip.status !== 'CANCELLED')
        .map((trip) => [trip.shipperId.toLowerCase(), trip]),
    );
    const couriers = await Promise.all(
      users.map(async (account): Promise<DeliveryCourierDto> => {
        const auth = await this.iam.getUserAuthorization(account.id);
        const trip = tripOf.get(account.id.toLowerCase());
        return {
          courierId: account.id,
          displayName: account.fullName,
          eligible:
            auth.status === 'ACTIVE' &&
            auth.roleCodes.includes(COURIER_ROLE) &&
            auth.permissionCodes.includes(PERMISSIONS.DELIVERY_ACCEPT),
          hasTripOnDate: trip !== undefined,
          ...(trip ? { tripId: trip.tripId, tripStatus: trip.status } : {}),
          activeDeliveries: trip?.stops?.length ?? 0,
        };
      }),
    );
    couriers.sort((a, b) => a.displayName.localeCompare(b.displayName, 'vi'));
    return { couriers };
  }
}
