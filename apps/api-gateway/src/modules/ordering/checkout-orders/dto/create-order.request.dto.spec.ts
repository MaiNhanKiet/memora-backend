import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateOrderBodyDto } from './create-order.request.dto';
import { toCreateOrderGrpcRequest } from '../mappers/checkout-orders-http.mapper';

const VALID_BODY = {
  selectedDraftIds: ['d1a2b3c4-d5e6-4f8a-9b0c-1d2e3f4a5b6c'],
  recipientName: 'Nguyen Van A',
  recipientPhone: '0901234567',
  recipientEmail: 'a@example.com',
  expectedTotal: 12500000,
};

async function errorsOf(body: Record<string, unknown>): Promise<string[]> {
  const errors = await validate(plainToInstance(CreateOrderBodyDto, body), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return errors.map((error) => error.property);
}

describe('CreateOrderBodyDto expectedTotal', () => {
  it('accepts an order with expectedTotal', async () => {
    await expect(errorsOf(VALID_BODY)).resolves.toEqual([]);
  });

  it.each([undefined, true])(
    'rejects a missing expectedTotal (confirmFinalQuote %s)',
    async (confirmFinalQuote) => {
      const { expectedTotal: _omitted, ...body } = VALID_BODY;
      void _omitted;
      await expect(
        errorsOf({
          ...body,
          ...(confirmFinalQuote ? { confirmFinalQuote } : {}),
        }),
      ).resolves.toEqual(['expectedTotal']);
    },
  );

  it('forwards expectedTotal for an order without confirmFinalQuote', () => {
    const body = plainToInstance(CreateOrderBodyDto, VALID_BODY);
    const request = toCreateOrderGrpcRequest(
      { userId: '11111111-1111-4111-8111-111111111111' },
      body,
    );
    expect(request.expectedTotal).toBe(12500000);
    expect(request).not.toHaveProperty('confirmFinalQuote');
  });
});
