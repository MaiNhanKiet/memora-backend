import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import type { IamGrpcPermissionResolver } from '../../../iam/authorization/iam-grpc-permission.resolver';
import type { PlatformAssetGrpcClient } from '../../clients/platform-asset-grpc.client';
import { CreateAssetUploadDto } from '../dto/asset.dto';
import { AssetUploadAccessService } from '../services/asset-upload-access.service';
import { AssetsController } from './assets.controller';

const USER = { userId: '11111111-1111-4111-8111-111111111111' };
const ASSET_ID = '22222222-2222-4222-8222-222222222222';
const PHOTO = {
  assetType: 'IMAGE' as const,
  fileName: 'ring.jpg',
  mimeType: 'image/jpeg',
  sizeBytes: 1000,
  isPrivate: true,
};
const MODEL = {
  assetType: 'MODEL_3D' as const,
  fileName: 'ring.glb',
  mimeType: 'model/gltf-binary',
  sizeBytes: 1000,
  isPrivate: true,
};

describe('AssetsController', () => {
  const client = { createUpload: jest.fn(), getUrl: jest.fn() };
  const hasAllPermissions = jest.fn();
  const controller = new AssetsController(
    client as unknown as PlatformAssetGrpcClient,
    new AssetUploadAccessService({
      hasAllPermissions,
    } as unknown as IamGrpcPermissionResolver),
  );

  beforeEach(() => {
    jest.resetAllMocks();
    client.createUpload.mockResolvedValue({
      assetId: ASSET_ID,
      uploadUrl: 'https://storage.example.test/put',
      method: 'PUT',
      headers: { 'Content-Type': 'image/jpeg' },
      expiresAt: '2026-12-27T08:15:00.000Z',
    });
  });

  it('lets any signed-in user send a private photo', async () => {
    await expect(controller.createUpload(USER, PHOTO)).resolves.toMatchObject({
      assetId: ASSET_ID,
      method: 'PUT',
    });
    expect(hasAllPermissions).not.toHaveBeenCalled();
    expect(client.createUpload).toHaveBeenCalledWith({
      actor: { userId: USER.userId },
      ...PHOTO,
    });
  });

  it.each([
    [MODEL, ['catalog.manage']],
    [{ ...MODEL, isPrivate: false }, ['catalog.manage']],
    [{ ...PHOTO, isPrivate: false }, ['catalog.manage']],
    [
      { ...PHOTO, assetType: 'AUDIO' as const, mimeType: 'audio/mpeg' },
      ['source.manage'],
    ],
    [
      { ...PHOTO, assetType: 'DOCUMENT' as const, mimeType: 'application/pdf' },
      ['knowledge.manage'],
    ],
  ])('asks IAM for the permission of %j', async (body, permissions) => {
    hasAllPermissions.mockResolvedValue(false);
    await expect(controller.createUpload(USER, body)).rejects.toThrow(
      ForbiddenException,
    );
    expect(hasAllPermissions).toHaveBeenCalledWith(USER, permissions);
    expect(client.createUpload).not.toHaveBeenCalled();

    hasAllPermissions.mockResolvedValue(true);
    await controller.createUpload(USER, body);
    expect(client.createUpload).toHaveBeenCalledTimes(1);
  });

  it.each([
    { ...PHOTO, mimeType: 'image/svg+xml' },
    { ...PHOTO, sizeBytes: 10 * 1024 * 1024 + 1 },
    {
      ...PHOTO,
      assetType: 'AUDIO' as const,
      mimeType: 'audio/mpeg',
      isPrivate: false,
    },
  ])('refuses %j before asking IAM', async (body) => {
    await expect(controller.createUpload(USER, body)).rejects.toThrow(
      BadRequestException,
    );
    expect(hasAllPermissions).not.toHaveBeenCalled();
  });

  it('returns the size as a number', async () => {
    client.getUrl.mockResolvedValue({
      url: 'https://storage.example.test/get',
      expiresAt: '2026-12-27T08:10:00.000Z',
      fileName: 'ring.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: '1000',
    });
    await expect(controller.getUrl(USER, ASSET_ID)).resolves.toMatchObject({
      sizeBytes: 1000,
    });
    expect(client.getUrl).toHaveBeenCalledWith({
      actor: { userId: USER.userId },
      assetId: ASSET_ID,
    });
  });

  it.each([
    [{}, []],
    [{ isPrivate: null }, []],
    [{ isPrivate: false }, []],
    [{ isPrivate: 'false' }, ['isPrivate']],
    [{ assetType: 'FINGERPRINT' }, ['assetType']],
    [{ assetType: 'ARTWORK' }, ['assetType']],
    [{ fileName: '../../secret.jpg' }, ['fileName']],
    [{ fileName: '   ' }, ['fileName']],
    [{ sizeBytes: 0 }, ['sizeBytes']],
    [{ sizeBytes: 1.5 }, ['sizeBytes']],
  ])('checks the body with %j', (change, wrong) => {
    const { isPrivate: _private, ...body } = PHOTO;
    const dto = plainToInstance(CreateAssetUploadDto, { ...body, ...change });
    expect(validateSync(dto).map(({ property }) => property)).toEqual(wrong);
    if (!('isPrivate' in change) || change.isPrivate === null) {
      expect(dto.isPrivate).toBe(true);
    }
  });
});
