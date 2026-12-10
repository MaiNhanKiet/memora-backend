import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import {
  ListActiveTemplatesUseCase,
  MemoryTemplateAdminUseCases,
} from './memory-template-admin.use-cases';
import type { MemoryTemplateRecord } from './memory-template.repository';

describe('Memory template use cases', () => {
  const admin = { userId: '11111111-1111-4111-8111-111111111111' };
  const templateId = '99999999-9999-4999-8999-999999999999';
  const updatedAt = new Date('2026-12-09T10:00:00.000Z');
  const previewKey =
    'memory-templates/0f8e2c3a-1111-4222-8333-444455556666/rose.webp';
  const theme = {
    primaryColor: '#B5546A',
    backgroundColor: '#FFF6F7',
    textColor: '#2B2B2B',
  };
  const stored: MemoryTemplateRecord = {
    id: templateId,
    code: 'ROMANTIC_ROSE',
    name: 'Romantic rose',
    status: 'ACTIVE',
    sortOrder: 0,
    theme: { ...theme, frameStyle: 'NONE' },
    sampleSections: [],
    templateVersion: 2,
    createdByUserId: admin.userId,
    updatedByUserId: admin.userId,
    createdAt: updatedAt,
    updatedAt,
  };

  const repository = {
    list: jest.fn(),
    listActive: jest.fn(),
    findById: jest.fn(),
    findByIds: jest.fn(),
    countUsage: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    deleteOrDeactivate: jest.fn(),
  };
  const storage = {
    presignUploadUrl: jest.fn(),
    presignGetUrl: jest.fn(),
    checkObjectExists: jest.fn(),
    headObject: jest.fn(),
    deleteObject: jest.fn(),
    getBucketName: jest.fn(),
  };
  let useCases: MemoryTemplateAdminUseCases;

  beforeEach(() => {
    jest.resetAllMocks();
    storage.presignGetUrl.mockResolvedValue('https://storage.memora.vn/x');
    storage.headObject.mockResolvedValue({ contentType: 'image/webp' });
    repository.countUsage.mockResolvedValue(0);
    useCases = new MemoryTemplateAdminUseCases(repository, storage);
  });

  const createRequest = {
    actor: admin,
    code: 'ROMANTIC_ROSE',
    name: 'Romantic rose',
    sortOrder: 0,
    theme,
    sampleSections: [{ contentType: 'TEXT' as const, title: 'Our story' }],
  };

  describe('create', () => {
    it('creates an ACTIVE template with the validated input', async () => {
      repository.create.mockResolvedValue({
        kind: 'created',
        template: stored,
      });

      const res = await useCases.create({
        ...createRequest,
        previewAssetKey: previewKey,
      });

      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          code: 'ROMANTIC_ROSE',
          theme: { ...theme, frameStyle: 'NONE' },
          previewAssetKey: previewKey,
          actorUserId: admin.userId,
        }),
      );
      expect(storage.headObject).toHaveBeenCalledWith(previewKey);
      expect(res).toMatchObject({ id: templateId, usageCount: 0 });
    });

    it('answers 409 MEMORY_TEMPLATE_CODE_EXISTS for a taken code', async () => {
      repository.create.mockResolvedValue({ kind: 'code_exists' });
      await expect(useCases.create(createRequest)).rejects.toThrow(
        new ConflictException('MEMORY_TEMPLATE_CODE_EXISTS'),
      );
    });

    it.each([
      [
        'a bad color',
        { theme: { ...theme, primaryColor: 'pink' } },
        'MEMORY_TEMPLATE_INVALID',
      ],
      [
        'more than 50 sample sections',
        {
          sampleSections: Array.from({ length: 51 }, () => ({
            contentType: 'TEXT' as const,
          })),
        },
        'MEMORY_TEMPLATE_INVALID',
      ],
      [
        'a layoutJson that is not an object',
        {
          sampleSections: [{ contentType: 'TEXT' as const, layoutJson: '[]' }],
        },
        'MEMORY_LAYOUT_INVALID',
      ],
    ])('answers 400 for %s', async (_label, patch, code) => {
      await expect(
        useCases.create({ ...createRequest, ...patch }),
      ).rejects.toThrow(new BadRequestException(code));
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('rejects an image key that is not an uploaded image', async () => {
      storage.headObject.mockResolvedValueOnce(undefined);
      await expect(
        useCases.create({ ...createRequest, previewAssetKey: previewKey }),
      ).rejects.toThrow(
        new BadRequestException('MEMORY_TEMPLATE_ASSET_NOT_UPLOADED'),
      );

      storage.headObject.mockResolvedValueOnce({ contentType: 'video/mp4' });
      await expect(
        useCases.create({ ...createRequest, backgroundAssetKey: previewKey }),
      ).rejects.toThrow(new BadRequestException('MEMORY_MEDIA_TYPE_MISMATCH'));
      expect(repository.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('applies the patch against expectedUpdatedAt', async () => {
      repository.findById.mockResolvedValue(stored);
      repository.update.mockResolvedValue({
        kind: 'updated',
        template: { ...stored, status: 'INACTIVE' },
      });
      repository.countUsage.mockResolvedValue(3);

      const res = await useCases.update({
        actor: admin,
        templateId,
        expectedUpdatedAt: updatedAt.toISOString(),
        status: 'INACTIVE',
        description: '',
      });

      expect(repository.update).toHaveBeenCalledWith(
        templateId,
        updatedAt,
        { status: 'INACTIVE', description: null },
        admin.userId,
      );
      expect(res).toMatchObject({ status: 'INACTIVE', usageCount: 3 });
    });

    it('answers 409 MEMORY_TEMPLATE_STALE when the template changed', async () => {
      repository.findById.mockResolvedValue(stored);
      repository.update.mockResolvedValue({ kind: 'stale' });

      await expect(
        useCases.update({
          actor: admin,
          templateId,
          expectedUpdatedAt: '2026-12-01T00:00:00.000Z',
          name: 'New name',
        }),
      ).rejects.toThrow(new ConflictException('MEMORY_TEMPLATE_STALE'));
    });

    it('answers 404 MEMORY_TEMPLATE_NOT_FOUND for an unknown template', async () => {
      repository.findById.mockResolvedValue(undefined);
      await expect(
        useCases.update({
          actor: admin,
          templateId,
          expectedUpdatedAt: updatedAt.toISOString(),
          name: 'x',
        }),
      ).rejects.toThrow(new NotFoundException('MEMORY_TEMPLATE_NOT_FOUND'));
      expect(repository.update).not.toHaveBeenCalled();
    });

    it('replaces the sample sections only when the list is sent', async () => {
      repository.findById.mockResolvedValue(stored);
      repository.update.mockResolvedValue({
        kind: 'updated',
        template: stored,
      });

      await useCases.update({
        actor: admin,
        templateId,
        expectedUpdatedAt: updatedAt.toISOString(),
        sampleSections: {},
      });

      expect(repository.update).toHaveBeenCalledWith(
        templateId,
        updatedAt,
        { sampleSections: [] },
        admin.userId,
      );
    });
  });

  describe('delete', () => {
    it('deactivates a template that cards use', async () => {
      repository.deleteOrDeactivate.mockResolvedValue({
        kind: 'deactivated',
        usageCount: 2,
      });
      await expect(
        useCases.delete({ actor: admin, templateId }),
      ).resolves.toEqual({ result: 'DEACTIVATED', usageCount: 2 });
    });

    it('deletes an unused template', async () => {
      repository.deleteOrDeactivate.mockResolvedValue({ kind: 'deleted' });
      await expect(
        useCases.delete({ actor: admin, templateId }),
      ).resolves.toEqual({ result: 'DELETED' });
      expect(repository.deleteOrDeactivate).toHaveBeenCalledWith(
        templateId,
        admin.userId,
      );
    });

    it('answers 404 for an unknown template', async () => {
      repository.deleteOrDeactivate.mockResolvedValue({ kind: 'not_found' });
      await expect(
        useCases.delete({ actor: admin, templateId }),
      ).rejects.toThrow(new NotFoundException('MEMORY_TEMPLATE_NOT_FOUND'));
    });
  });

  describe('initiateMediaUpload', () => {
    it('signs a memory-templates/ key with the declared image type', async () => {
      storage.presignUploadUrl.mockResolvedValue({
        uploadUrl: 'https://storage.memora.vn/put',
        expiresAt: new Date('2026-12-09T10:15:00.000Z'),
      });

      const res = await useCases.initiateMediaUpload({
        actor: admin,
        fileName: 'rose preview.webp',
        contentType: 'image/webp',
        fileSize: 1024,
      });

      expect(res.assetKey).toMatch(
        /^memory-templates\/[0-9a-f-]{36}\/rose_preview\.webp$/,
      );
      expect(storage.presignUploadUrl).toHaveBeenCalledWith(
        res.assetKey,
        'image/webp',
        900,
      );
    });

    it('rejects a type that is not jpeg, png or webp, and files over 10 MB', async () => {
      await expect(
        useCases.initiateMediaUpload({
          actor: admin,
          fileName: 'a.heic',
          contentType: 'image/heic',
          fileSize: 1024,
        }),
      ).rejects.toThrow(
        new BadRequestException('MEMORY_MEDIA_TYPE_NOT_ALLOWED'),
      );
      await expect(
        useCases.initiateMediaUpload({
          actor: admin,
          fileName: 'a.png',
          contentType: 'image/png',
          fileSize: 10 * 1024 * 1024 + 1,
        }),
      ).rejects.toThrow(BadRequestException);
      expect(storage.presignUploadUrl).not.toHaveBeenCalled();
    });
  });

  describe('ListActiveTemplatesUseCase', () => {
    it('returns only the ACTIVE catalog from the repository', async () => {
      repository.listActive.mockResolvedValue([
        { ...stored, backgroundAssetKey: previewKey },
      ]);
      const res = await new ListActiveTemplatesUseCase(
        repository,
        storage,
      ).execute({ actor: admin });

      expect(repository.list).not.toHaveBeenCalled();
      expect(res.items).toEqual([
        expect.objectContaining({
          id: templateId,
          code: 'ROMANTIC_ROSE',
          backgroundUrl: 'https://storage.memora.vn/x',
        }),
      ]);
      expect(res.items[0]).not.toHaveProperty('usageCount');
    });
  });
  describe('MK-06 kit id and version', () => {
    it('creates with kitTemplateId and version 1 by default', async () => {
      repository.create.mockResolvedValue({
        kind: 'created',
        template: stored,
      });
      await useCases.create({
        ...createRequest,
        kitTemplateId: 'sweet-ribbon',
      });
      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          kitTemplateId: 'sweet-ribbon',
          templateVersion: 1,
        }),
      );
    });

    it('answers 409 MEMORY_TEMPLATE_KIT_ID_EXISTS for a taken kit id', async () => {
      repository.create.mockResolvedValue({ kind: 'kit_id_exists' });
      await expect(
        useCases.create({ ...createRequest, kitTemplateId: 'sweet-ribbon' }),
      ).rejects.toThrow(new ConflictException('MEMORY_TEMPLATE_KIT_ID_EXISTS'));
    });

    it.each(['Sweet-Ribbon', 'sweet_ribbon', '-sweet', 'a'])(
      'rejects the kit id %p with 400 MEMORY_TEMPLATE_INVALID',
      async (kitTemplateId) => {
        await expect(
          useCases.create({ ...createRequest, kitTemplateId }),
        ).rejects.toThrow(new BadRequestException('MEMORY_TEMPLATE_INVALID'));
        expect(repository.create).not.toHaveBeenCalled();
      },
    );

    it('raises the version and refuses to lower it', async () => {
      repository.findById.mockResolvedValue(stored);
      repository.update.mockResolvedValue({
        kind: 'updated',
        template: { ...stored, templateVersion: 3 },
      });
      await expect(
        useCases.update({
          actor: admin,
          templateId,
          expectedUpdatedAt: updatedAt.toISOString(),
          templateVersion: 3,
        }),
      ).resolves.toMatchObject({ templateVersion: 3 });
      expect(repository.update).toHaveBeenCalledWith(
        templateId,
        updatedAt,
        { templateVersion: 3 },
        admin.userId,
      );

      repository.update.mockClear();
      await expect(
        useCases.update({
          actor: admin,
          templateId,
          expectedUpdatedAt: updatedAt.toISOString(),
          templateVersion: 1,
        }),
      ).rejects.toThrow(new BadRequestException('MEMORY_TEMPLATE_INVALID'));
      expect(repository.update).not.toHaveBeenCalled();
    });

    it('clears the kit id with an empty string', async () => {
      repository.findById.mockResolvedValue({
        ...stored,
        kitTemplateId: 'sweet-ribbon',
      });
      repository.update.mockResolvedValue({
        kind: 'updated',
        template: stored,
      });
      await useCases.update({
        actor: admin,
        templateId,
        expectedUpdatedAt: updatedAt.toISOString(),
        kitTemplateId: '',
      });
      expect(repository.update).toHaveBeenCalledWith(
        templateId,
        updatedAt,
        { kitTemplateId: null },
        admin.userId,
      );
    });

    it('lists kitTemplateId and templateVersion for customers', async () => {
      repository.listActive.mockResolvedValue([
        { ...stored, kitTemplateId: 'sweet-ribbon' },
      ]);
      const list = new ListActiveTemplatesUseCase(repository, storage);
      await expect(list.execute({ actor: admin })).resolves.toMatchObject({
        items: [{ kitTemplateId: 'sweet-ribbon', templateVersion: 2 }],
      });
    });
  });
});
