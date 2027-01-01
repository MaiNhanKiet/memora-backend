import {
  BadRequestException,
  ConflictException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { status } from '@grpc/grpc-js';
import { firstValueFrom } from 'rxjs';
import { GrpcExceptionFilter } from '@app/common';
import type { CreateAssetUploadRequest } from '@app/contracts';
import type { Asset } from './asset.repository';
import { AssetUseCases } from './asset.use-cases';

const OWNER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const ID = '33333333-3333-4333-8333-333333333333';
const NO_STORAGE = {
  code: status.UNAVAILABLE,
  message: 'ASSET_STORAGE_UNAVAILABLE',
};

/** What the Gateway receives: the filter hides the message of most server errors. */
async function sentError(call: Promise<unknown>): Promise<unknown> {
  const error: unknown = await call.catch((e: unknown) => e);
  return firstValueFrom(
    new GrpcExceptionFilter().catch(error, undefined as never),
  ).catch((e: unknown) => e);
}

const EXPIRES = new Date('2026-12-27T08:15:00.000Z');
const PHOTO: CreateAssetUploadRequest = {
  actor: { userId: OWNER },
  assetType: 'IMAGE',
  fileName: ' Ảnh của An.jpg ',
  mimeType: 'image/jpeg',
  sizeBytes: 1000,
};
const STORED: Asset = {
  id: ID,
  assetType: 'IMAGE',
  storageKey: `private/images/2026/${ID}.jpg`,
  fileName: 'ring.jpg',
  mimeType: 'image/jpeg',
  sizeBytes: 1000,
  isPrivate: true,
  uploadedByUserId: OWNER,
};

function setup(available = true) {
  const assets = {
    create: jest.fn(),
    find: jest.fn(),
    findMany: jest.fn().mockResolvedValue([]),
    markDeleted: jest.fn(),
  };
  const storage = {
    available,
    presignUpload: jest
      .fn()
      .mockResolvedValue({ url: 'https://s3/put', expiresAt: EXPIRES }),
    presignRead: jest
      .fn()
      .mockResolvedValue({ url: 'https://s3/get', expiresAt: EXPIRES }),
    exists: jest.fn().mockResolvedValue(true),
    readRange: jest.fn(),
    delete: jest.fn().mockResolvedValue(undefined),
  };
  return { assets, storage, useCases: new AssetUseCases(assets, storage) };
}

describe('AssetUseCases', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockReturnValue();
  });

  it('creates a private file whose path says nothing about the person', async () => {
    const { assets, storage, useCases } = setup();
    const result = await useCases.createUpload(PHOTO);
    const [[saved]] = assets.create.mock.calls as [[Asset]];
    expect(saved).toMatchObject({
      assetType: 'IMAGE',
      fileName: 'Ảnh của An.jpg',
      isPrivate: true,
      uploadedByUserId: OWNER,
    });
    expect(saved.storageKey).toMatch(
      /^private\/images\/\d{4}\/[0-9a-f-]{36}\.jpg$/,
    );
    expect(storage.presignUpload).toHaveBeenCalledWith(
      saved.storageKey,
      { mimeType: 'image/jpeg', sizeBytes: 1000 },
      900,
    );
    expect(result).toEqual({
      assetId: saved.id,
      uploadUrl: 'https://s3/put',
      method: 'PUT',
      headers: { 'Content-Type': 'image/jpeg' },
      expiresAt: EXPIRES.toISOString(),
    });
  });

  it('takes the drawing of an engraving from a service', async () => {
    const { assets, useCases } = setup();
    const drawing = {
      actor: { userId: OWNER },
      assetType: 'ARTWORK',
      fileName: 'khac.svg',
      mimeType: 'image/svg+xml',
      sizeBytes: 1000,
    } as const;
    await useCases.createUpload(drawing);
    expect(assets.create).toHaveBeenCalledWith(
      expect.objectContaining({
        assetType: 'ARTWORK',
        isPrivate: true,
        storageKey: expect.stringMatching(/\.svg$/) as string,
      }),
    );
    await expect(
      useCases.createUpload({ ...drawing, mimeType: 'text/html' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('keeps a file public only when asked', async () => {
    const { assets, useCases } = setup();
    await useCases.createUpload({ ...PHOTO, isPrivate: false });
    expect(assets.create).toHaveBeenCalledWith(
      expect.objectContaining({ isPrivate: false }),
    );
  });

  it.each([
    [
      { isPrivate: false, fileName: 'SOLI_001_1-bìa.jpg' },
      'shop/images/SOLI_001_1-bia',
    ],
    [
      { isPrivate: false, fileName: 'Đá đỏ (mới).v2.jpg' },
      'shop/images/Da-do-moi-v2',
    ],
    [{ isPrivate: false, fileName: '!!!.jpg' }, 'shop/images/file'],
    [
      {
        assetType: 'MODEL_3D',
        mimeType: 'model/gltf-binary',
        isPrivate: false,
        fileName: 'RUBY_ROUND.glb',
      },
      'shop/models/RUBY_ROUND',
    ],
    [
      {
        assetType: 'DOCUMENT',
        mimeType: 'text/markdown',
        fileName: '3-do-size.md',
      },
      'documents/3-do-size',
    ],
  ] as const)('names a file of the store after %j', async (change, path) => {
    const { assets, useCases } = setup();
    await useCases.createUpload({ ...PHOTO, ...change });
    const [[saved]] = assets.create.mock.calls as [[Asset]];
    const extension = saved.storageKey.split('.').pop();
    expect(saved.storageKey).toBe(
      `${path}--${saved.id.slice(0, 8)}.${extension}`,
    );
  });

  it.each([
    { fileName: '../x.jpg' },
    { fileName: '' },
    { fileName: 'a\u0000.jpg' },
    { mimeType: 'text/html' },
    { sizeBytes: 11 * 1024 * 1024 },
    { assetType: 'FINGERPRINT' as 'IMAGE' },
  ])('refuses %j', async (change) => {
    const { assets, useCases } = setup();
    await expect(
      useCases.createUpload({ ...PHOTO, ...change }),
    ).rejects.toThrow(BadRequestException);
    expect(assets.create).not.toHaveBeenCalled();
  });

  it('answers 503 without storage and leaves no row', async () => {
    const { assets, useCases } = setup(false);
    expect(await sentError(useCases.createUpload(PHOTO))).toEqual(NO_STORAGE);
    expect(assets.create).not.toHaveBeenCalled();
  });

  it('opens a file for its owner, and a public one for anybody signed in', async () => {
    const { assets, useCases } = setup();
    assets.find.mockResolvedValue(STORED);
    await expect(
      useCases.getUrl({ actor: { userId: OWNER }, assetId: ID }),
    ).resolves.toMatchObject({ url: 'https://s3/get', fileName: 'ring.jpg' });
    assets.find.mockResolvedValue({ ...STORED, isPrivate: false });
    await expect(
      useCases.getUrl({ actor: { userId: OTHER }, assetId: ID }),
    ).resolves.toMatchObject({ url: 'https://s3/get' });
  });

  it.each([
    ["somebody else's private file", STORED, OTHER],
    [
      'a file made by the system',
      { ...STORED, uploadedByUserId: undefined },
      OWNER,
    ],
    [
      'a fingerprint, even for its owner',
      { ...STORED, assetType: 'FINGERPRINT' as const },
      OWNER,
    ],
    [
      'a public fingerprint',
      { ...STORED, assetType: 'FINGERPRINT' as const, isPrivate: false },
      OTHER,
    ],
    ['nothing', undefined, OWNER],
  ])('answers the same 404 for %s', async (_name, asset, userId) => {
    const { assets, storage, useCases } = setup();
    assets.find.mockResolvedValue(asset);
    await expect(
      useCases.getUrl({ actor: { userId }, assetId: ID }),
    ).rejects.toThrow(new NotFoundException('ASSET_NOT_FOUND'));
    expect(storage.exists).not.toHaveBeenCalled();
  });

  it('opens a fingerprint for one minute, only when a service asks for one', async () => {
    const { assets, storage, useCases } = setup();
    const print: Asset = { ...STORED, assetType: 'FINGERPRINT' };
    const request = {
      actor: { userId: OWNER },
      assetId: ID,
      fingerprint: true,
    };
    assets.find.mockResolvedValue(print);
    await expect(useCases.getUrl(request)).resolves.toMatchObject({
      url: 'https://s3/get',
    });
    expect(storage.presignRead).toHaveBeenCalledWith(
      print.storageKey,
      print,
      60,
    );
    // Of somebody else, or another file than was asked for.
    const notFound = new NotFoundException('ASSET_NOT_FOUND');
    await expect(
      useCases.getUrl({ ...request, actor: { userId: OTHER } }),
    ).rejects.toThrow(notFound);
    assets.find.mockResolvedValue(STORED);
    await expect(useCases.getUrl(request)).rejects.toThrow(notFound);
  });

  it('answers 409 when the file was never sent and 503 when storage fails', async () => {
    const { assets, storage, useCases } = setup();
    assets.find.mockResolvedValue(STORED);
    const request = { actor: { userId: OWNER }, assetId: ID };
    storage.exists.mockResolvedValueOnce(false);
    await expect(useCases.getUrl(request)).rejects.toThrow(
      new ConflictException('ASSET_NOT_UPLOADED'),
    );
    storage.exists.mockRejectedValueOnce(new Error('timeout'));
    expect(await sentError(useCases.getUrl(request))).toEqual(NO_STORAGE);
  });

  describe('resolve', () => {
    const PUBLIC: Asset = { ...STORED, id: OTHER, isPrivate: false };

    it('signs public files at the start of the hour and never gives a link to a private one', async () => {
      const { assets, storage, useCases } = setup();
      jest.useFakeTimers({ now: new Date('2026-12-28T09:42:10.500Z') });
      try {
        assets.findMany.mockResolvedValue([
          STORED,
          PUBLIC,
          { ...PUBLIC, id: OWNER, assetType: 'FINGERPRINT' },
        ]);
        const { items = [] } = await useCases.resolve({
          ids: [ID, OTHER, OTHER.toUpperCase(), OWNER, 'not-an-id'],
          verifyStored: false,
        });
        expect(assets.findMany).toHaveBeenCalledWith([ID, OTHER, OWNER]);
        expect(items.map(({ url }) => url)).toEqual([
          undefined,
          'https://s3/get',
          undefined,
        ]);
        expect(items[0]).not.toHaveProperty('stored');
        expect(storage.exists).not.toHaveBeenCalled();
        expect(storage.presignRead.mock.calls).toEqual([
          [PUBLIC.storageKey, PUBLIC, 7200, new Date('2026-12-28T09:00:00Z')],
        ]);
      } finally {
        jest.useRealTimers();
      }
    });

    it.each(['MODEL_3D', 'ARTWORK'] as const)(
      'opens a private %s for ten minutes when asked',
      async (assetType) => {
        const { assets, storage, useCases } = setup();
        const model: Asset = { ...STORED, assetType };
        assets.findMany.mockResolvedValue([model]);
        await expect(
          useCases.resolve({
            ids: [ID],
            verifyStored: false,
            withPrivateLinks: true,
          }),
        ).resolves.toMatchObject({
          items: [{ id: ID, url: 'https://s3/get' }],
        });
        expect(storage.presignRead.mock.calls).toEqual([
          [model.storageKey, model, 600],
        ]);
      },
    );

    it.each(['AUDIO', 'FINGERPRINT', 'IMAGE'] as const)(
      'never opens a private %s, not even next to a model',
      async (assetType) => {
        const { assets, storage, useCases } = setup();
        assets.findMany.mockResolvedValue([
          { ...STORED, assetType: 'MODEL_3D' },
          { ...STORED, id: OTHER, assetType },
        ]);
        await expect(
          useCases.resolve({
            ids: [ID, OTHER],
            verifyStored: false,
            withPrivateLinks: true,
          }),
        ).rejects.toThrow(BadRequestException);
        expect(storage.presignRead).not.toHaveBeenCalled();
      },
    );

    it('says which files were really uploaded', async () => {
      const { assets, storage, useCases } = setup();
      assets.findMany.mockResolvedValue([PUBLIC]);
      storage.exists.mockResolvedValue(false);
      await expect(
        useCases.resolve({ ids: [OTHER], verifyStored: true }),
      ).resolves.toMatchObject({ items: [{ id: OTHER, stored: false }] });
    });

    it('says who uploaded a file', async () => {
      const { assets, useCases } = setup();
      assets.findMany.mockResolvedValue([
        STORED,
        { ...STORED, id: OTHER, uploadedByUserId: undefined },
      ]);
      const { items = [] } = await useCases.resolve({
        ids: [ID, OTHER],
        verifyStored: false,
      });
      expect(items.map(({ uploadedByUserId }) => uploadedByUserId)).toEqual([
        OWNER,
        undefined,
      ]);
    });

    it('answers without links when storage is off, but cannot verify', async () => {
      const { assets, useCases } = setup(false);
      assets.findMany.mockResolvedValue([PUBLIC]);
      const { items } = await useCases.resolve({
        ids: [OTHER],
        verifyStored: false,
      });
      expect(items).toHaveLength(1);
      expect(items?.[0]).not.toHaveProperty('url');
      expect(
        await sentError(useCases.resolve({ ids: [OTHER], verifyStored: true })),
      ).toEqual(NO_STORAGE);
    });
  });

  describe('delete', () => {
    it('deletes the objects, then the rows', async () => {
      const { assets, storage, useCases } = setup();
      assets.findMany.mockResolvedValue([STORED]);
      await useCases.delete({ ids: [ID, ID.toUpperCase(), 'not-an-id'] });
      expect(assets.findMany).toHaveBeenCalledWith([ID]);
      expect(storage.delete).toHaveBeenCalledWith(STORED.storageKey);
      expect(assets.markDeleted).toHaveBeenCalledWith([ID]);
    });

    it('does nothing for files that are gone', async () => {
      const { assets, storage, useCases } = setup(false);
      await expect(useCases.delete({ ids: [ID] })).resolves.toEqual({});
      expect(storage.delete).not.toHaveBeenCalled();
      expect(assets.markDeleted).not.toHaveBeenCalled();
    });

    it('keeps the rows when the storage fails or is off', async () => {
      const failing = setup();
      failing.assets.findMany.mockResolvedValue([STORED]);
      failing.storage.delete.mockRejectedValue(new Error('timeout'));
      const off = setup(false);
      off.assets.findMany.mockResolvedValue([STORED]);
      for (const { assets, useCases } of [failing, off]) {
        expect(await sentError(useCases.delete({ ids: [ID] }))).toEqual(
          NO_STORAGE,
        );
        expect(assets.markDeleted).not.toHaveBeenCalled();
      }
    });
  });

  it('reads the nodes only of a stored 3D model', async () => {
    const { assets, storage, useCases } = setup();
    assets.find.mockResolvedValueOnce(STORED);
    await expect(useCases.readGlbStructure({ assetId: ID })).rejects.toThrow(
      new NotFoundException('ASSET_NOT_FOUND'),
    );
    assets.find.mockResolvedValue({ ...STORED, assetType: 'MODEL_3D' });
    storage.readRange.mockResolvedValueOnce(undefined);
    await expect(useCases.readGlbStructure({ assetId: ID })).rejects.toThrow(
      new ConflictException('ASSET_NOT_UPLOADED'),
    );
    storage.readRange.mockRejectedValueOnce(new Error('timeout'));
    expect(await sentError(useCases.readGlbStructure({ assetId: ID }))).toEqual(
      NO_STORAGE,
    );
  });
});
