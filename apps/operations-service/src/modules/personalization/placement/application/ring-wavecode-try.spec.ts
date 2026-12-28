import type { ObjectStoragePort } from '../../../shared/object-storage/object-storage.port';
import type { ProcessingWorkerPort } from '../../shared/source-processing/application/processing-worker.port';
import { ServiceUnavailableException, ConflictException } from '@nestjs/common';
import {
  CheckDesignReviewArUseCase,
  ScanDesignReviewArUseCase,
} from './design-review.use-cases';
import type { ArFrameScanService } from '../../shared/source-processing/application/ar-frame-scan.service';
import type {
  DesignReviewSupport,
  GetDesignReviewUseCase,
} from './design-review.use-cases';
import type { PlacementSupport } from './placement-support';
import type { ArCheckService } from './ar-check.service';
import {
  RING_WAVECODE_RENDER_LIMIT,
  RingWavecodeService,
  planRingRender,
  ringWavecodePrefix,
} from './ring-wavecode.service';

const ORDER = 'order-1';
const VERSION = 'version-1';
const PREFIX = ringWavecodePrefix(ORDER, VERSION);
const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);
const KEY_A = `${PREFIX}by-hash/${HASH_A}/wavecode.svg`;

describe('ring wavecode "Try" limit (decision 10/12/2026)', () => {
  const stored = {
    segmentStartMs: 1500,
    waveStyle: 'CLASSIC',
    vectorAssetKey: KEY_A,
    ringWavecodeRenders: 3,
  };

  it('reuses the stored render when segment and style are unchanged, even at the limit', () => {
    expect(
      planRingRender(
        stored,
        { segmentStartMs: 1500, waveStyle: 'CLASSIC' },
        PREFIX,
      ),
    ).toBe('REUSE');
    expect(
      planRingRender(
        { ...stored, ringWavecodeRenders: RING_WAVECODE_RENDER_LIMIT },
        { segmentStartMs: 1500, waveStyle: 'CLASSIC' },
        PREFIX,
      ),
    ).toBe('REUSE');
  });

  it('renders a new segment or style while renders remain', () => {
    expect(
      planRingRender(
        stored,
        { segmentStartMs: 4000, waveStyle: 'CLASSIC' },
        PREFIX,
      ),
    ).toBe('RENDER');
    expect(
      planRingRender(
        stored,
        { segmentStartMs: 1500, waveStyle: 'HAIRLINE' },
        PREFIX,
      ),
    ).toBe('RENDER');
    expect(
      planRingRender(
        undefined,
        { segmentStartMs: 0, waveStyle: 'CLASSIC' },
        PREFIX,
      ),
    ).toBe('RENDER');
  });

  it('refuses the 21st render of a version', () => {
    expect(
      planRingRender(
        { ...stored, ringWavecodeRenders: RING_WAVECODE_RENDER_LIMIT - 1 },
        { segmentStartMs: 9000, waveStyle: 'CLASSIC' },
        PREFIX,
      ),
    ).toBe('RENDER');
    expect(
      planRingRender(
        { ...stored, ringWavecodeRenders: RING_WAVECODE_RENDER_LIMIT },
        { segmentStartMs: 9000, waveStyle: 'CLASSIC' },
        PREFIX,
      ),
    ).toBe('LIMIT');
  });

  it('does not reuse a placement that points at the source file (default segment)', () => {
    expect(
      planRingRender(
        {
          ...stored,
          vectorAssetKey: 'personalization/soundwave/order-1/selected/s1/w.svg',
        },
        { segmentStartMs: 1500, waveStyle: 'CLASSIC' },
        PREFIX,
      ),
    ).toBe('RENDER');
  });
});

describe('RingWavecodeService.removeSupersededRenders', () => {
  function service(keys: string[], failOn?: string) {
    const deleted: string[] = [];
    const storage = {
      listObjectKeys: jest.fn((prefix: string) =>
        Promise.resolve(keys.filter((k) => k.startsWith(prefix))),
      ),
      deleteObject: jest.fn((key: string) => {
        if (key === failOn) return Promise.reject(new Error('boom'));
        deleted.push(key);
        return Promise.resolve();
      }),
    };
    const svc = new RingWavecodeService(
      {} as ProcessingWorkerPort,
      storage as unknown as ObjectStoragePort,
    );
    return { svc, deleted, storage };
  }

  const files = [
    KEY_A,
    `${PREFIX}by-hash/${HASH_A}/wavecode_alpha.png`,
    `${PREFIX}by-hash/${HASH_B}/wavecode.svg`,
    `${PREFIX}by-hash/${HASH_B}/wavecode_alpha.png`,
    `${PREFIX}wavecode.svg`, // worker file, outside by-hash
    `${PREFIX}ar/target.png`, // AR output, outside by-hash
    `${ringWavecodePrefix(ORDER, 'version-0')}by-hash/${HASH_B}/wavecode.svg`, // older version
  ];

  it('keeps the current render folder and deletes only other renders of the same version', async () => {
    const { svc, deleted } = service(files);
    await expect(
      svc.removeSupersededRenders(ORDER, VERSION, KEY_A),
    ).resolves.toBe(2);
    expect(deleted).toEqual([
      `${PREFIX}by-hash/${HASH_B}/wavecode.svg`,
      `${PREFIX}by-hash/${HASH_B}/wavecode_alpha.png`,
    ]);
  });

  it('deletes every render of the version when the placement uses the source file', async () => {
    const { svc, deleted } = service(files);
    await expect(
      svc.removeSupersededRenders(ORDER, VERSION, undefined),
    ).resolves.toBe(4);
    expect(deleted.every((key) => key.startsWith(`${PREFIX}by-hash/`))).toBe(
      true,
    );
  });

  it('never throws when storage fails', async () => {
    const { svc } = service(files, `${PREFIX}by-hash/${HASH_B}/wavecode.svg`);
    await expect(
      svc.removeSupersededRenders(ORDER, VERSION, KEY_A),
    ).resolves.toBe(0);
  });
});

// Manager AR check (2026-12-11): same re-check as the customer's submit, on the owner's design.
describe('CheckDesignReviewArUseCase', () => {
  const actor = { kind: 'USER', userId: 'manager-1' };
  const placement = { placementHash: 'h', widthMm: 6, heightMm: 6 };
  function setup(versionStatus = 'IN_REVIEW', enabled = true) {
    const support = {
      requireUserId: jest.fn(),
      requireReview: jest
        .fn()
        .mockResolvedValue({ reviewId: 'r1', ringItemVersionId: 'v1' }),
      locate: jest.fn().mockResolvedValue({
        order: { orderId: 'o1', ownerCustomerIdentityId: 'owner-1' },
        item: { ringItemId: 'ri1', versionStatus },
        package: 'FINGERPRINT',
        placement,
      }),
    };
    const source = { sourceId: 's1' };
    const placements = { resolveSource: jest.fn().mockResolvedValue(source) };
    const arChecks = {
      isEnabled: jest.fn().mockReturnValue(enabled),
      recheckIfNeeded: jest.fn().mockResolvedValue(undefined),
    };
    const detail = { execute: jest.fn().mockResolvedValue({ reviewId: 'r1' }) };
    const useCase = new CheckDesignReviewArUseCase(
      support as unknown as DesignReviewSupport,
      placements as unknown as PlacementSupport,
      arChecks as unknown as ArCheckService,
      detail as unknown as GetDesignReviewUseCase,
    );
    return { useCase, placements, arChecks, detail, source };
  }

  it('re-checks the owner design of a version under review and returns the detail', async () => {
    const t = setup();
    await expect(t.useCase.execute({ actor, reviewId: 'r1' })).resolves.toEqual(
      { reviewId: 'r1' },
    );
    const item: unknown = expect.objectContaining({
      customerIdentityId: 'owner-1',
      orderId: 'o1',
      ringItemId: 'ri1',
      versionId: 'v1',
      package: 'FINGERPRINT',
    });
    expect(t.placements.resolveSource).toHaveBeenCalledWith(item);
    expect(t.arChecks.recheckIfNeeded).toHaveBeenCalledWith(
      item,
      t.source,
      placement,
    );
    expect(t.detail.execute).toHaveBeenCalledWith({ actor, reviewId: 'r1' });
  });

  it('answers 503 AR_CHECK_DISABLED when the worker is off', async () => {
    const t = setup('IN_REVIEW', false);
    await expect(
      t.useCase.execute({ actor, reviewId: 'r1' }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(t.arChecks.recheckIfNeeded).not.toHaveBeenCalled();
  });

  it('refuses a version the Manager can no longer act on', async () => {
    const t = setup('MANAGER_APPROVED');
    await expect(
      t.useCase.execute({ actor, reviewId: 'r1' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(t.arChecks.recheckIfNeeded).not.toHaveBeenCalled();
  });
});

// Staff AR scan test (2026-12-11): a frame against the artwork of the placement under review.
describe('ScanDesignReviewArUseCase', () => {
  const actor = { kind: 'USER', userId: 'manager-1' };
  const placement = { vectorAssetKey: 'personalization/x.svg' };
  function setup(versionStatus = 'SUBMITTED') {
    const support = {
      requireUserId: jest.fn(),
      requireReview: jest
        .fn()
        .mockResolvedValue({ reviewId: 'r1', ringItemVersionId: 'v1' }),
      locate: jest.fn().mockResolvedValue({
        order: { orderId: 'o1', ownerCustomerIdentityId: 'owner-1' },
        item: { ringItemId: 'ri1', versionStatus },
        package: 'SOUNDWAVE',
        placement,
      }),
    };
    const source = { sourceId: 's1' };
    const placements = { resolveSource: jest.fn().mockResolvedValue(source) };
    const arChecks = {
      artworkOfStored: jest
        .fn()
        .mockReturnValue({ key: 'personalization/art_alpha.png' }),
    };
    const scanner = {
      scan: jest.fn().mockResolvedValue({ matched: true, quad: [] }),
    };
    const useCase = new ScanDesignReviewArUseCase(
      support as unknown as DesignReviewSupport,
      placements as unknown as PlacementSupport,
      arChecks as unknown as ArCheckService,
      scanner as unknown as ArFrameScanService,
    );
    return { useCase, arChecks, scanner, source };
  }
  const frame = new Uint8Array([1, 2, 3]);

  it('scans the frame against the artwork the AR check measures', async () => {
    const t = setup();
    await expect(
      t.useCase.execute({ actor, reviewId: 'r1', frame }),
    ).resolves.toEqual({ matched: true, quad: [] });
    const item: unknown = expect.objectContaining({
      customerIdentityId: 'owner-1',
      ringItemId: 'ri1',
      versionId: 'v1',
    });
    expect(t.arChecks.artworkOfStored).toHaveBeenCalledWith(
      item,
      t.source,
      placement,
    );
    expect(t.scanner.scan).toHaveBeenCalledWith(frame, [
      { id: 'ri1', key: 'personalization/art_alpha.png' },
    ]);
  });

  it('refuses a version the Manager can no longer act on', async () => {
    const t = setup('MANAGER_APPROVED');
    await expect(
      t.useCase.execute({ actor, reviewId: 'r1', frame }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(t.scanner.scan).not.toHaveBeenCalled();
  });
});
