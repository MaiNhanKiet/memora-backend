import { BadRequestException } from '@nestjs/common';
import { ClaimSlaUseCases } from '../../../after-sales/claim-sla/application/claim-sla.use-cases';
import { PickupAppointmentUseCases } from './pickup-appointment.use-cases';
import { PICKUP_DATE_NOT_AVAILABLE, PickupCalendar } from './pickup-calendar';

const ORDER_ID = '3f6c2f0e-5a4b-4c1d-9a8e-1b2c3d4e5f60';
const APPOINTMENT_ID = '8b1d7c52-0f3a-4e6b-b7a9-5c4d3e2f1a00';
const ACTOR = { customerIdentityId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' };

/** Monday 2026-12-14 09:00 Asia/Ho_Chi_Minh, before the 18:00 close. */
const NOW = new Date('2026-12-14T02:00:00Z');

function holidaysPort(dates: string[]) {
  return {
    listBetween: jest.fn((from: string, to: string) =>
      Promise.resolve(dates.filter((date) => date >= from && date <= to)),
    ),
  };
}

function calendar(holidays: string[]) {
  return new PickupCalendar(
    { get: () => undefined } as never,
    holidaysPort(holidays),
  );
}

describe('B7 pickup calendar and holidays', () => {
  it('lists Store pickup dates without business holidays', async () => {
    const withoutHolidays = await calendar([]).pickupDates(NOW);
    expect(withoutHolidays).toContain('2026-12-16');
    expect(withoutHolidays).toContain('2026-12-25');
    const dates = await calendar(['2026-12-16', '2026-12-25']).pickupDates(NOW);
    expect(dates).not.toContain('2026-12-16');
    expect(dates).not.toContain('2026-12-25');
    expect(dates).toContain('2026-12-17');
    expect(dates).toEqual(
      withoutHolidays.filter(
        (date) => date !== '2026-12-16' && date !== '2026-12-25',
      ),
    );
  });

  describe('PickupAppointmentUseCases.set', () => {
    function setup(holidays: string[]) {
      const repository = {
        schedule: jest
          .fn()
          .mockResolvedValue({ appointmentId: APPOINTMENT_ID }),
      };
      const orders = {
        getContext: jest.fn().mockResolvedValue({
          orderId: ORDER_ID,
          ownerIdentityId: ACTOR.customerIdentityId,
          fulfillmentMode: 'PICKUP',
          status: 'READY_FOR_HANDOVER',
          finalConfirmationId: 'fc',
          items: [{ ringItemId: 'r1', ringItemVersionId: 'v1' }],
        }),
      };
      const finalQc = {
        getProof: jest.fn().mockResolvedValue({
          ready: true,
          items: [{ ringItemId: 'r1', ringItemVersionId: 'v1' }],
        }),
      };
      const useCases = new PickupAppointmentUseCases(
        repository as never,
        orders as never,
        finalQc as never,
        calendar(holidays),
      );
      return { useCases, repository };
    }
    const book = (date: string) => ({
      orderId: ORDER_ID,
      date,
      expectUnscheduled: true,
    });

    it('rejects booking or changing a pickup on a holiday with 400', async () => {
      const { useCases, repository } = setup(['2026-12-16']);
      const error = await useCases
        .set(book('2026-12-16') as never, ACTOR)
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).message).toBe(
        PICKUP_DATE_NOT_AVAILABLE,
      );
      expect(repository.schedule).not.toHaveBeenCalled();
    });

    it('still books a normal pickup date', async () => {
      const { useCases, repository } = setup(['2026-12-16']);
      await useCases.set(book('2026-12-17') as never, ACTOR);
      expect(repository.schedule).toHaveBeenCalledWith(
        expect.objectContaining({ orderId: ORDER_ID, date: '2026-12-17' }),
      );
    });
  });

  describe('ClaimSlaUseCases.createHoliday', () => {
    it('returns affected pickup appointments without cancelling anything', async () => {
      const repository = {
        createHoliday: jest.fn().mockResolvedValue({
          id: 'hhhhhhhh-hhhh-4hhh-8hhh-hhhhhhhhhhhh',
          date: '2026-12-25',
          name: 'Christmas',
          createdByUserId: 'u',
          createdAt: new Date('2026-12-10T00:00:00Z'),
        }),
      };
      const deliveries = {
        orderIdsOn: jest.fn().mockResolvedValue(['d1']),
        pickupOrderIdsOn: jest.fn().mockResolvedValue(['p1', 'p2']),
      };
      const useCases = new ClaimSlaUseCases(repository as never, deliveries);
      const result = await useCases.createHoliday(
        { actor: {}, date: '2026-12-25', name: 'Christmas' },
        'u',
      );
      expect(deliveries.pickupOrderIdsOn).toHaveBeenCalledWith('2026-12-25');
      expect(result.deliveryImpact).toEqual({
        affectedDeliveryCount: 1,
        affectedOrderIds: ['d1'],
        affectedPickupCount: 2,
        affectedPickupOrderIds: ['p1', 'p2'],
      });
      // The port only reads: nothing exposes a cancel operation.
      expect(Object.keys(deliveries)).toEqual([
        'orderIdsOn',
        'pickupOrderIdsOn',
      ]);
    });
  });
});

// Day view (2026-12-11): Store pickups of one date with the order state.
describe('PickupAppointmentUseCases.listOnDate', () => {
  const OTHER = '4a5b6c7d-8e9f-4a0b-9c1d-2e3f4a5b6c7d';
  function setup() {
    const repository = {
      listOnDate: jest.fn().mockResolvedValue({
        rows: [
          {
            appointmentId: APPOINTMENT_ID,
            orderId: ORDER_ID,
            date: '2026-12-14',
            status: 'SCHEDULED',
            handoverStatus: 'NONE',
          },
          {
            appointmentId: APPOINTMENT_ID,
            orderId: OTHER,
            date: '2026-12-14',
            status: 'COMPLETED',
            handoverStatus: 'COMPLETED',
          },
        ],
        total: 2,
      }),
    };
    const orders = {
      getContext: jest.fn((orderId: string) =>
        orderId === ORDER_ID
          ? Promise.resolve({
              orderId,
              orderNumber: 'ORD-1',
              status: 'READY_FOR_HANDOVER',
              finalPaymentSatisfied: false,
              invoiceIssued: true,
              pickupBlocked: true,
              items: [{ ringItemId: 'r1', ringItemVersionId: 'v1' }],
            })
          : Promise.reject(new Error('commerce down')),
      ),
    };
    const useCases = new PickupAppointmentUseCases(
      repository as never,
      orders as never,
      {} as never,
      calendar([]),
    );
    return { useCases, repository };
  }

  it('adds the order state and keeps a row whose order cannot be read', async () => {
    const { useCases, repository } = setup();
    const result = await useCases.listOnDate({
      date: '2026-12-14',
      page: 2,
      limit: 10,
    });
    expect(repository.listOnDate).toHaveBeenCalledWith('2026-12-14', 10, 10);
    expect(result).toMatchObject({ page: 2, limit: 10, total: 2 });
    expect(result.items[0]).toMatchObject({
      orderNo: 'ORD-1',
      ringCount: 1,
      readyForPickup: true,
      fullyPaid: false,
      invoiceIssued: true,
      pickupBlocked: true,
      handoverStatus: 'NONE',
      orderKnown: true,
    });
    expect(result.items[1]).toMatchObject({
      orderId: OTHER,
      orderKnown: false,
      handoverStatus: 'COMPLETED',
    });
  });

  it('rejects a bad date or a limit above 50', async () => {
    const { useCases, repository } = setup();
    for (const query of [
      { date: '14/12/2026' },
      { date: '2026-12-14', limit: 51 },
      { date: '2026-12-14', page: -1 },
    ])
      await expect(useCases.listOnDate(query)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    expect(repository.listOnDate).not.toHaveBeenCalled();
  });
});
