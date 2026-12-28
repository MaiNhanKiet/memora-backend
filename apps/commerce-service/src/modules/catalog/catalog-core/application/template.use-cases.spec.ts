import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { CATALOG_REPOSITORY } from './catalog.repository';
import {
  CATALOG_READ_CACHE,
  type CatalogReadCache,
} from './catalog-read-cache.port';
import {
  GetTemplateByIdUseCase,
  ListTemplatesUseCase,
} from './template-query.use-cases';
import { TEMPLATE_ASSET_PROBE } from './template-asset-probe';
import {
  CreateTemplateUseCase,
  PublishTemplateUseCase,
  UpdateTemplateUseCase,
} from './template.use-cases';

const passThroughCache: CatalogReadCache = {
  read: (_name, _params, load) => load(),
  invalidate: () => Promise.resolve(),
};

describe('Template UseCases', () => {
  let listTemplatesUseCase: ListTemplatesUseCase;
  let getTemplateByIdUseCase: GetTemplateByIdUseCase;
  let createTemplateUseCase: CreateTemplateUseCase;
  let publishTemplateUseCase: PublishTemplateUseCase;
  let updateTemplateUseCase: UpdateTemplateUseCase;

  const mockRepository = {
    findManyTemplates: jest.fn(),
    findTemplateById: jest.fn(),
    findTemplateByCode: jest.fn(),
    createTemplate: jest.fn(),
    updateTemplate: jest.fn(),
    countSellableVariantsForTemplate: jest.fn(),
    findRequiredGroupsWithoutStones: jest.fn().mockResolvedValue([]),
  };

  const probe = { isReachable: jest.fn() };

  beforeEach(async () => {
    probe.isReachable.mockReset().mockResolvedValue(true);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ListTemplatesUseCase,
        GetTemplateByIdUseCase,
        CreateTemplateUseCase,
        PublishTemplateUseCase,
        UpdateTemplateUseCase,
        { provide: CATALOG_REPOSITORY, useValue: mockRepository },
        { provide: CATALOG_READ_CACHE, useValue: passThroughCache },
        {
          provide: TEMPLATE_ASSET_PROBE,
          useValue: probe,
        },
      ],
    }).compile();

    listTemplatesUseCase =
      module.get<ListTemplatesUseCase>(ListTemplatesUseCase);
    getTemplateByIdUseCase = module.get<GetTemplateByIdUseCase>(
      GetTemplateByIdUseCase,
    );
    createTemplateUseCase = module.get<CreateTemplateUseCase>(
      CreateTemplateUseCase,
    );
    publishTemplateUseCase = module.get<PublishTemplateUseCase>(
      PublishTemplateUseCase,
    );
    updateTemplateUseCase = module.get<UpdateTemplateUseCase>(
      UpdateTemplateUseCase,
    );
    jest.clearAllMocks();
  });

  describe('ListTemplatesUseCase', () => {
    it('should return paginated templates', async () => {
      mockRepository.findManyTemplates.mockResolvedValue({
        rows: [
          {
            id: 'uuid-1',
            code: 'T-01',
            name: 'Classic Solitaire',
            description: 'A classic ring',
            glbAssetKey: 'models/t-01.glb',
            stoneLayout: 'NONE',
            designSupportedPersonalizationPackages: ['NONE'],
            galleryImages: [],
            status: 'ACTIVE',
            createdAt: new Date('2026-01-01'),
            updatedAt: new Date('2026-01-01'),
          },
        ],
        total: 1,
      });

      const result = await listTemplatesUseCase.execute({
        pagination: { page: 1, limit: 10 },
      });

      expect(result.data).toHaveLength(1);
      expect(result.data[0].templateCode).toBe('T-01');
      expect(result.pagination.total).toBe(1);
    });
  });

  describe('GetTemplateByIdUseCase', () => {
    it('should throw NotFoundException if template does not exist or is inactive', async () => {
      mockRepository.findTemplateById.mockResolvedValue(undefined);

      await expect(
        getTemplateByIdUseCase.execute({ templateId: 'non-existent' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should return mapped template if active', async () => {
      mockRepository.findTemplateById.mockResolvedValue({
        id: 'uuid-1',
        code: 'T-01',
        name: 'Classic Solitaire',
        description: 'A classic ring',
        glbAssetKey: 'models/t-01.glb',
        stoneLayout: 'NONE',
        designSupportedPersonalizationPackages: ['NONE'],
        galleryImages: [],
        status: 'ACTIVE',
        createdAt: new Date('2026-01-01'),
        updatedAt: new Date('2026-01-01'),
      });

      const result = await getTemplateByIdUseCase.execute({
        templateId: 'uuid-1',
      });
      expect(result.id).toBe('uuid-1');
      expect(result.name).toBe('Classic Solitaire');
    });
  });

  describe('CreateTemplateUseCase', () => {
    it('should throw ConflictException if template code already exists', async () => {
      mockRepository.findTemplateByCode.mockResolvedValue({ id: 't-1' });

      await expect(
        createTemplateUseCase.execute({
          code: 'T-01',
          name: 'Classic Solitaire',
          glbAssetKey: 'models/t-01.glb',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('should create template in DRAFT status', async () => {
      mockRepository.findTemplateByCode.mockResolvedValue(undefined);
      mockRepository.createTemplate.mockResolvedValue({
        id: 'uuid-created',
        code: 'T-NEW',
        name: 'New Ring',
        description: 'New ring desc',
        glbAssetKey: 'models/new.glb',
        stoneLayout: 'NONE',
        designSupportedPersonalizationPackages: ['NONE'],
        galleryImages: [],
        status: 'DRAFT',
        createdAt: new Date('2026-01-01'),
        updatedAt: new Date('2026-01-01'),
      });

      const res = await createTemplateUseCase.execute({
        code: 'T-NEW',
        name: 'New Ring',
        glbAssetKey: 'models/new.glb',
      });

      expect(res.id).toBe('uuid-created');
      expect(res.status).toBe('DRAFT');
    });
  });

  describe('UpdateTemplateUseCase', () => {
    const existing = {
      id: 't-1',
      code: 'T1',
      name: 'Old',
      glbAssetKey: 'models/a.glb',
      status: 'ACTIVE',
      galleryImages: [],
      createdAt: new Date('2026-12-01T00:00:00Z'),
      updatedAt: new Date('2026-12-08T08:00:00.000Z'),
    };

    it('passes expectedUpdatedAt to the repository guard', async () => {
      mockRepository.findTemplateById.mockResolvedValue(existing);
      mockRepository.updateTemplate.mockResolvedValue({
        ...existing,
        description: 'New',
      });

      await updateTemplateUseCase.execute({
        templateId: 't-1',
        description: 'New',
        expectedUpdatedAt: '2026-12-08T08:00:00.000Z',
      });

      expect(mockRepository.updateTemplate).toHaveBeenCalledWith('t-1', {
        description: 'New',
        expectedUpdatedAt: new Date('2026-12-08T08:00:00.000Z'),
      });
    });

    it('surfaces TEMPLATE_CHANGED from the repository', async () => {
      mockRepository.findTemplateById.mockResolvedValue(existing);
      mockRepository.updateTemplate.mockRejectedValue(
        new ConflictException('TEMPLATE_CHANGED:2026-12-08T09:00:00.000Z'),
      );

      await expect(
        updateTemplateUseCase.execute({
          templateId: 't-1',
          description: 'Stale',
          expectedUpdatedAt: '2026-12-08T08:00:00.000Z',
        }),
      ).rejects.toThrow('TEMPLATE_CHANGED:2026-12-08T09:00:00.000Z');
    });

    it('rejects a malformed expectedUpdatedAt without writing', async () => {
      mockRepository.findTemplateById.mockResolvedValue(existing);

      await expect(
        updateTemplateUseCase.execute({
          templateId: 't-1',
          description: 'New',
          expectedUpdatedAt: 'not-a-date',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(mockRepository.updateTemplate).not.toHaveBeenCalled();
    });

    it('keeps the old behaviour when expectedUpdatedAt is omitted', async () => {
      mockRepository.findTemplateById.mockResolvedValue(existing);
      mockRepository.updateTemplate.mockResolvedValue(existing);

      await updateTemplateUseCase.execute({ templateId: 't-1', name: 'N' });

      expect(mockRepository.updateTemplate).toHaveBeenCalledWith('t-1', {
        name: 'N',
      });
    });
  });

  describe('PublishTemplateUseCase', () => {
    it('should throw BadRequestException if template has no variants', async () => {
      mockRepository.findTemplateById.mockResolvedValue({
        id: 't-1',
        status: 'DRAFT',
      });
      mockRepository.countSellableVariantsForTemplate.mockResolvedValue(0);

      await expect(
        publishTemplateUseCase.execute({ templateId: 't-1' }),
      ).rejects.toThrow(BadRequestException);
    });

    const primaryImage = {
      id: 'img-1',
      assetKey: 'templates/t-1/gallery/a.jpg',
      sortOrder: 0,
      isPrimary: true,
    };
    const draft = (over: Record<string, unknown> = {}) => ({
      id: 't-1',
      status: 'DRAFT',
      glbAssetKey: 'models/t-01.glb',
      galleryImages: [primaryImage],
      updatedAt: new Date('2026-01-01'),
      ...over,
    });
    const published = {
      id: 't-1',
      code: 'T-01',
      name: 'Ring',
      description: '',
      glbAssetKey: 'models/t-01.glb',
      stoneLayout: 'NONE',
      designSupportedPersonalizationPackages: ['NONE'],
      galleryImages: [primaryImage],
      status: 'ACTIVE',
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
    };

    it('should publish template when it has at least one variant', async () => {
      mockRepository.findTemplateById.mockResolvedValue(draft());
      mockRepository.countSellableVariantsForTemplate.mockResolvedValue(2);
      mockRepository.updateTemplate.mockResolvedValue(published);

      const res = await publishTemplateUseCase.execute({ templateId: 't-1' });
      expect(res.status).toBe('ACTIVE');
      expect(mockRepository.updateTemplate).toHaveBeenCalledWith('t-1', {
        status: 'ACTIVE',
      });
    });

    it.each(['', '   '])(
      'rejects an empty glbAssetKey (%j) with TEMPLATE_ASSET_REQUIRED',
      async (glbAssetKey) => {
        mockRepository.findTemplateById.mockResolvedValue(
          draft({ glbAssetKey }),
        );
        mockRepository.countSellableVariantsForTemplate.mockResolvedValue(1);
        await expect(
          publishTemplateUseCase.execute({ templateId: 't-1' }),
        ).rejects.toThrow('TEMPLATE_ASSET_REQUIRED');
        expect(mockRepository.updateTemplate).not.toHaveBeenCalled();
      },
    );

    it('rejects an unreachable GLB with TEMPLATE_ASSET_UNAVAILABLE', async () => {
      probe.isReachable.mockResolvedValueOnce(false);
      mockRepository.findTemplateById.mockResolvedValue(draft());
      mockRepository.countSellableVariantsForTemplate.mockResolvedValue(1);
      await expect(
        publishTemplateUseCase.execute({ templateId: 't-1' }),
      ).rejects.toThrow('TEMPLATE_ASSET_UNAVAILABLE:');
    });

    it.each([
      ['no image', []],
      ['no primary', [{ ...primaryImage, isPrimary: false }]],
      [
        'two primaries',
        [primaryImage, { ...primaryImage, id: 'img-2', sortOrder: 1 }],
      ],
    ])(
      'rejects %s with TEMPLATE_PRIMARY_IMAGE_REQUIRED',
      async (_n, gallery) => {
        mockRepository.findTemplateById.mockResolvedValue(
          draft({ galleryImages: gallery }),
        );
        mockRepository.countSellableVariantsForTemplate.mockResolvedValue(1);
        await expect(
          publishTemplateUseCase.execute({ templateId: 't-1' }),
        ).rejects.toThrow('TEMPLATE_PRIMARY_IMAGE_REQUIRED');
      },
    );

    it('passes expectedUpdatedAt to the repository guard', async () => {
      mockRepository.findTemplateById.mockResolvedValue(draft());
      mockRepository.countSellableVariantsForTemplate.mockResolvedValue(1);
      mockRepository.updateTemplate.mockResolvedValue(published);
      await publishTemplateUseCase.execute({
        templateId: 't-1',
        expectedUpdatedAt: '2026-01-01T00:00:00.000Z',
      });
      expect(mockRepository.updateTemplate).toHaveBeenCalledWith('t-1', {
        status: 'ACTIVE',
        expectedUpdatedAt: new Date('2026-01-01T00:00:00.000Z'),
      });
    });

    it('rejects a malformed expectedUpdatedAt', async () => {
      await expect(
        publishTemplateUseCase.execute({
          templateId: 't-1',
          expectedUpdatedAt: 'nope',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
