import { renderNotification } from './notification-templates';

const ORDER = '11111111-1111-4111-8111-111111111111';
const NOTICE = '70000000-0000-4000-8000-000000000002';
const BASE = 'https://memora.example';

describe('04 / 04b delivery window templates', () => {
  const d1 = {
    orderCode: 'MEM-1',
    deliveryDate: '2026-12-15',
    timeWindow: '09:00–12:00',
    actionPath: `/orders/${ORDER}/delivery?notice=${NOTICE}`,
  };

  it('the D-1 reminder prints the link to the window confirmation screen', () => {
    expect(renderNotification('DELIVERY_REMINDER_D1', d1, BASE).body).toContain(
      `${BASE}/orders/${ORDER}/delivery?notice=${NOTICE}`,
    );
  });

  it('the D-1 reminder requires its link', () => {
    expect(() =>
      renderNotification(
        'DELIVERY_REMINDER_D1',
        { ...d1, actionPath: '' },
        BASE,
      ),
    ).toThrow();
  });

  it('the decline notices render with their link', () => {
    for (const type of [
      'DELIVERY_DECLINED_REBOOK',
      'DELIVERY_DECLINE_PICKUP_READY',
    ] as const)
      expect(
        renderNotification(
          type,
          {
            orderCode: 'MEM-1',
            deliveryDate: '2026-12-15',
            actionPath: `/orders/${ORDER}`,
          },
          BASE,
        ).body,
      ).toContain(`${BASE}/orders/${ORDER}`);
  });
});
