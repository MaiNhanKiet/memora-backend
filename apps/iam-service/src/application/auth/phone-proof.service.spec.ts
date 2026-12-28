import { ConflictException, UnauthorizedException } from '@nestjs/common';
import type { RedisPhoneProofStore } from '../../persistence/redis/phone-proof.store';
import { PhoneProofService } from './phone-proof.service';

const PROOF = { proofId: 'proof-1', phone: '+84912345678' };

function setup() {
  const used = new Set<string>();
  const store = {
    claim: jest.fn((id: string) => {
      const isNew = !used.has(id);
      used.add(id);
      return Promise.resolve(isNew);
    }),
    release: jest.fn((id: string) => {
      used.delete(id);
      return Promise.resolve();
    }),
  };
  const service = new PhoneProofService(
    { verify: jest.fn().mockResolvedValue(PROOF) },
    store as unknown as RedisPhoneProofStore,
  );
  return { service, store };
}

describe('PhoneProofService', () => {
  it('refuses a token that already succeeded', async () => {
    const { service } = setup();
    const use = jest.fn().mockResolvedValue({ spent: true, result: 'ok' });

    await expect(service.withProof('token', use)).resolves.toBe('ok');
    await expect(service.withProof('token', use)).rejects.toEqual(
      new UnauthorizedException('PHONE_PROOF_INVALID'),
    );
    expect(use).toHaveBeenCalledTimes(1);
    expect(use).toHaveBeenCalledWith(PROOF.phone);
  });

  it('lets the same token be sent again when nothing changed', async () => {
    const { service } = setup();
    const use = jest
      .fn()
      .mockResolvedValueOnce({ spent: false, result: 'ask' })
      .mockResolvedValueOnce({ spent: true, result: 'done' });

    await expect(service.withProof('token', use)).resolves.toBe('ask');
    await expect(service.withProof('token', use)).resolves.toBe('done');
  });

  it('releases the token when the use fails, and keeps the original error', async () => {
    const { service, store } = setup();
    store.release.mockRejectedValue(new Error('redis is down'));

    await expect(
      service.withProof('token', () =>
        Promise.reject(new ConflictException('PHONE_IN_USE')),
      ),
    ).rejects.toEqual(new ConflictException('PHONE_IN_USE'));
    expect(store.release).toHaveBeenCalledWith(PROOF.proofId);
  });

  it('runs only one of two requests with the same token at once', async () => {
    const { service } = setup();
    const use = jest.fn().mockResolvedValue({ spent: true, result: 'ok' });

    const results = await Promise.allSettled([
      service.withProof('token', use),
      service.withProof('token', use),
    ]);

    expect(results.map((result) => result.status).sort()).toEqual([
      'fulfilled',
      'rejected',
    ]);
    expect(use).toHaveBeenCalledTimes(1);
  });
});
