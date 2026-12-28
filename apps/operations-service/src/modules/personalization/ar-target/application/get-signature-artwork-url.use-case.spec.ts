import {
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  ProcessingWorkerError,
  type ProcessingWorkerPort,
} from '../../shared/source-processing/application/processing-worker.port';
import { ArFrameScanService } from '../../shared/source-processing/application/ar-frame-scan.service';
import { MatchArFrameUseCase } from './match-ar-frame.use-case';
import { GetRingDisplayUseCase } from './get-ring-display.use-case';
import type { ObjectStoragePort } from '../../shared/object-storage/object-storage.port';
import { GetSignatureArtworkUrlUseCase } from './get-signature-artwork-url.use-case';
import { signatureArtworkKindOf } from './signature-artwork.port';

/** MK-SIG: signed URL of the production-locked engraving SVG for the memory poster. */
describe('GetSignatureArtworkUrlUseCase', () => {
  const ringItemId = '11111111-1111-4111-8111-111111111111';
  const key =
    'personalization/fingerprint/o/selected/s/versions/v0/fingerprint.svg';
  const reader = { lockedArtwork: jest.fn(), lockedVersion: jest.fn() };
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

/** AR scan (2026-12-11): one frame against ring AR targets only, through the worker. */
describe('MatchArFrameUseCase', () => {
  const ringKey =
    'personalization/ar/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/target.png';
  const frame = new Uint8Array([0xff, 0xd8, 0xff]);
  const worker = { scanArFrame: jest.fn() };
  const useCase = new MatchArFrameUseCase(
    new ArFrameScanService(worker as unknown as ProcessingWorkerPort),
  );
  const target = {
    id: '33333333-3333-4333-8333-333333333333',
    arTargetAssetKey: ringKey,
  };

  beforeEach(() => jest.resetAllMocks());

  it('sends the frame as base64 and flattens the quad of the match', async () => {
    worker.scanArFrame.mockResolvedValue({
      checkerVersion: 'ar-sift-1',
      matched: true,
      targetId: target.id,
      confidence: 0.8,
      inliers: 40,
      correlation: 0.7,
      quad: [
        [1, 2],
        [3, 4],
        [5, 6],
        [7, 8],
      ],
      frameWidth: 1280,
      frameHeight: 960,
      skipped: [],
    });
    await expect(
      useCase.execute({ frame, targets: [target] }),
    ).resolves.toEqual({
      matched: true,
      targetId: target.id,
      confidence: 0.8,
      inliers: 40,
      correlation: 0.7,
      quad: [1, 2, 3, 4, 5, 6, 7, 8],
      frameWidth: 1280,
      frameHeight: 960,
      checkerVersion: 'ar-sift-1',
    });
    expect(worker.scanArFrame).toHaveBeenCalledWith({
      frameBase64: Buffer.from(frame).toString('base64'),
      targets: [{ id: target.id, key: ringKey }],
    });
  });

  it('accepts ring AR target keys only, and checks the frame and target list', async () => {
    await expect(
      useCase.execute({
        frame,
        targets: [
          { id: 'x', arTargetAssetKey: 'personalization/fingerprint/a.png' },
        ],
      }),
    ).rejects.toThrow('INVALID_AR_TARGET_KEY');
    await expect(
      useCase.execute({ frame: new Uint8Array(), targets: [target] }),
    ).rejects.toThrow('AR_FRAME_INVALID');
    await expect(useCase.execute({ frame, targets: [] })).rejects.toThrow(
      'AR_SCAN_TARGETS_INVALID',
    );
    await expect(
      useCase.execute({
        frame: new Uint8Array(3 * 1024 * 1024 + 1),
        targets: [target],
      }),
    ).rejects.toThrow('AR_FRAME_TOO_LARGE');
    expect(worker.scanArFrame).not.toHaveBeenCalled();
  });

  it('maps worker failures', async () => {
    worker.scanArFrame.mockRejectedValueOnce(
      new ProcessingWorkerError('DATA', 'bad', 'IMAGE_UNREADABLE'),
    );
    await expect(
      useCase.execute({ frame, targets: [target] }),
    ).rejects.toBeInstanceOf(BadRequestException);
    worker.scanArFrame.mockRejectedValueOnce(
      new ProcessingWorkerError('TRANSIENT', 'down'),
    );
    await expect(useCase.execute({ frame, targets: [target] })).rejects.toThrow(
      'AR_SCAN_UNAVAILABLE',
    );
  });
});

/** AR scan 3D: the recognised ring's locked design for the scanner. */
describe('GetRingDisplayUseCase', () => {
  const RING = '11111111-1111-4111-8111-111111111111';
  const ORDER_ID = '22222222-2222-4222-8222-222222222222';
  const VERSION = '33333333-3333-4333-8333-333333333333';
  const svgKey = 'personalization/fingerprint/o/selected/s/v/engraved.svg';
  function setup(placement: unknown = undefined) {
    const locks = {
      lockedArtwork: jest.fn(),
      lockedVersion: jest
        .fn()
        .mockResolvedValue({ orderId: ORDER_ID, ringItemVersionId: VERSION }),
    };
    const orders = {
      getProductionContext: jest.fn().mockResolvedValue({
        items: [
          {
            ringItemId: RING,
            ringItemVersionId: VERSION,
            ringTemplateId: 'tpl',
            templateVariantId: 'var',
            templateName: 'Signet',
            materialName: 'Bạc 925',
            standardSize: 12,
            targetSize: 13,
            gemstones: [{ gemstoneOptionId: 'g1', quantity: 2 }],
            personalizationPackage: 'FINGERPRINT',
          },
        ],
      }),
    };
    const personalization = {
      getOrderPersonalizationContext: jest.fn().mockResolvedValue({
        ringItems: [
          { ringItemId: RING, template: { templateCode: 'SIGNET_002_FP' } },
        ],
      }),
    };
    const placements = {
      findPlacement: jest.fn().mockResolvedValue(placement),
    };
    const storage = {
      objectExists: jest.fn().mockResolvedValue(true),
      presignGet: jest.fn().mockResolvedValue({
        url: 'https://storage.memora.style/engraved.svg',
        expiresAt: new Date('2026-12-11T10:05:00Z'),
      }),
    };
    const useCase = new GetRingDisplayUseCase(
      locks,
      orders as never,
      personalization,
      placements as never,
      storage as unknown as ObjectStoragePort,
    );
    return { useCase, storage };
  }

  it('returns the configuration and the engraving placement of the locked version', async () => {
    const { useCase, storage } = setup({
      vectorAssetKey: svgKey,
      surfaceId: 'TOP_FACE',
      surfaceType: 'PLANE',
      centerUMm: 0,
      centerVMm: 1,
      widthMm: 6,
      heightMm: 6,
      rotationDeg: 0,
      mappingVersion: 'v1',
    });
    await expect(useCase.execute({ ringItemId: RING })).resolves.toMatchObject({
      ringTemplateId: 'tpl',
      templateCode: 'SIGNET_002_FP',
      materialName: 'Bạc 925',
      targetSize: 13,
      gemstones: [{ gemstoneOptionId: 'g1', quantity: 2 }],
      engraving: {
        kind: 'FINGERPRINT',
        svgUrl: 'https://storage.memora.style/engraved.svg',
        surfaceId: 'TOP_FACE',
        widthMm: 6,
        mappingVersion: 'v1',
      },
    });
    expect(storage.presignGet).toHaveBeenCalledWith(svgKey, {
      expiresInSeconds: 300,
      contentType: 'image/svg+xml',
    });
  });

  it('leaves the engraving out when there is no processed SVG', async () => {
    const { useCase } = setup({
      vectorAssetKey: 'personalization/other/x.png',
    });
    const ring = await useCase.execute({ ringItemId: RING });
    expect(ring.engraving).toBeUndefined();
    expect(ring.ringTemplateId).toBe('tpl');
  });
});
