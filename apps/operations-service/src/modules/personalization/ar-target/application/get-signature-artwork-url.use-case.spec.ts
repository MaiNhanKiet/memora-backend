import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { ObjectStoragePort } from '../../shared/object-storage/object-storage.port';
import { GetSignatureArtworkUrlUseCase } from './get-signature-artwork-url.use-case';
import { signatureArtworkKindOf } from './signature-artwork.port';

/** MK-SIG: signed URL of the production-locked engraving SVG for the memory poster. */
describe('GetSignatureArtworkUrlUseCase', () => {
  const ringItemId = '11111111-1111-4111-8111-111111111111';
  const key =
    'personalization/fingerprint/o/selected/s/versions/v0/fingerprint.svg';
  const reader = { lockedArtwork: jest.fn() };
  const storage = { objectExists: jest.fn(), presignGet: jest.fn() };
  const useCase = new GetSignatureArtworkUrlUseCase(
    reader,
    storage as unknown as ObjectStoragePort,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    reader.lockedArtwork.mockResolvedValue({
      assetKey: key,
      kind: 'FINGERPRINT',
    });
    storage.objectExists.mockResolvedValue(true);
    storage.presignGet.mockResolvedValue({
      url: 'https://storage.memora.style/x.svg',
      expiresAt: new Date('2026-12-11T00:15:00Z'),
    });
  });

  it('signs the locked SVG for 15 minutes', async () => {
    await expect(useCase.execute({ ringItemId })).resolves.toEqual({
      svgUrl: 'https://storage.memora.style/x.svg',
      kind: 'FINGERPRINT',
      expiresAt: '2026-12-11T00:15:00.000Z',
    });
    expect(storage.presignGet).toHaveBeenCalledWith(key, {
      expiresInSeconds: 900,
      contentType: 'image/svg+xml',
    });
  });

  it('answers NOT_FOUND without a locked artwork or a stored object', async () => {
    reader.lockedArtwork.mockResolvedValueOnce(undefined);
    await expect(useCase.execute({ ringItemId })).rejects.toThrow(
      NotFoundException,
    );
    storage.objectExists.mockResolvedValueOnce(false);
    await expect(useCase.execute({ ringItemId })).rejects.toThrow(
      NotFoundException,
    );
  });

  it('answers UNAVAILABLE when storage cannot sign', async () => {
    storage.presignGet.mockRejectedValue(new Error('down'));
    await expect(useCase.execute({ ringItemId })).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it('only accepts processed FP/SW SVG keys', () => {
    expect(signatureArtworkKindOf(key)).toBe('FINGERPRINT');
    expect(
      signatureArtworkKindOf(
        'personalization/soundwave/o/selected/s/wavecode-classic.svg',
      ),
    ).toBe('SOUNDWAVE');
    expect(
      signatureArtworkKindOf('personalization/fingerprint/o/raw.png'),
    ).toBeUndefined();
    expect(
      signatureArtworkKindOf('personalization/ar/x/target.svg'),
    ).toBeUndefined();
    expect(
      signatureArtworkKindOf('personalization/fingerprint/../secret.svg'),
    ).toBeUndefined();
  });
});
