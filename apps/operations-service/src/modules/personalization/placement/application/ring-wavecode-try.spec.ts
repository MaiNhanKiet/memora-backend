import type { ObjectStoragePort } from '../../../shared/object-storage/object-storage.port';
import type { ProcessingWorkerPort } from '../../shared/source-processing/application/processing-worker.port';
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
