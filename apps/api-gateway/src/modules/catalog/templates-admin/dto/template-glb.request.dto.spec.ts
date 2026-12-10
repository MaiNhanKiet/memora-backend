import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { RegisterTemplateGlbBodyDto } from './template-glb.request.dto';
import { toRegisterGlbGrpcRequest } from '../mappers/admin-template-http.mapper';

const TEMPLATE_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const BODY = { assetKey: `templates/${TEMPLATE_ID}/models/new.glb` };

async function errorsOf(body: Record<string, unknown>): Promise<string[]> {
  const errors = await validate(
    plainToInstance(RegisterTemplateGlbBodyDto, body),
    { whitelist: true, forbidNonWhitelisted: true },
  );
  return errors.map((error) => error.property);
}

describe('RegisterTemplateGlbBodyDto expectedPendingRevision', () => {
  it.each([undefined, 'NONE', '7b1e2c4d-9a8f-4e3b-a1c2-d3e4f5a6b7c8'])(
    'accepts %s',
    async (expectedPendingRevision) => {
      await expect(
        errorsOf({
          ...BODY,
          ...(expectedPendingRevision ? { expectedPendingRevision } : {}),
        }),
      ).resolves.toEqual([]);
    },
  );

  it.each(['', 'latest', 'none'])('rejects %p', async (value) => {
    await expect(
      errorsOf({ ...BODY, expectedPendingRevision: value }),
    ).resolves.toEqual(['expectedPendingRevision']);
  });

  it('forwards the revision to the gRPC request only when sent', () => {
    const actor = { userId: '11111111-1111-4111-8111-111111111111' };
    expect(
      toRegisterGlbGrpcRequest(actor, TEMPLATE_ID, {
        ...BODY,
        expectedPendingRevision: 'NONE',
      }).expectedPendingRevision,
    ).toBe('NONE');
    expect(
      toRegisterGlbGrpcRequest(actor, TEMPLATE_ID, BODY),
    ).not.toHaveProperty('expectedPendingRevision');
  });
});
