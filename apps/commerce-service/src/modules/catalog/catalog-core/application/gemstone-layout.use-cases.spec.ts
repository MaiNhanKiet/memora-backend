import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { CatalogReadCache } from './catalog-read-cache.port';
import { compatibilityRevision } from './catalog.mapper';
import type { CatalogRepository } from './catalog.repository';
import { gemstoneLayoutRevision } from './gemstone-layout';
import {
  GetAdminGemstoneLayoutUseCase,
  ReplaceGemstoneLayoutUseCase,
} from './gemstone-layout.use-cases';
import { UpdateCompatibilitiesUseCase } from './gemstone.use-cases';

describe('gemstone layout use cases (CAT-LAYOUT)', () => {
  const templateId = '11111111-1111-4111-8111-111111111111';
  const actor = { userId: '22222222-2222-4222-8222-222222222222' };
  const group = {
    id: 'g-main',
    code: 'MAIN',
    isRequired: true,
    sequenceNo: 1,
    slots: [
      {
        id: 's1',
        code: 'GEM_SLOT_MAIN_1',
        slotIndex: 1,
        glbNodeName: 'GEM_SLOT_MAIN_1',
      },
    ],
  };
  const repository = {
    findTemplateById: jest.fn(),
    findGemstoneLayout: jest.fn(),
    findAllVariantsByTemplateId: jest.fn(),
    findCompatibilityRows: jest.fn(),
    replaceGemstoneLayout: jest.fn(),
  };
  const cache = { invalidate: jest.fn() };

  beforeEach(() => {
    jest.resetAllMocks();
    repository.findTemplateById.mockResolvedValue({
      id: templateId,
      status: 'DRAFT',
    });
    repository.findGemstoneLayout.mockResolvedValue([group]);
    repository.findAllVariantsByTemplateId.mockResolvedValue([
      { id: 'v1' },
      { id: 'v2' },
    ]);
    repository.findCompatibilityRows.mockResolvedValue([
      {
        templateVariantId: 'v1',
        gemstoneGroupId: 'g-main',
        gemstoneOptionId: 'o2',
      },
      {
        templateVariantId: 'v1',
        gemstoneGroupId: 'g-main',
        gemstoneOptionId: 'o1',
      },
    ]);
  });

  it('reads a DRAFT layout with every variant x group and its revision', async () => {
    const useCase = new GetAdminGemstoneLayoutUseCase(
      repository as unknown as CatalogRepository,
    );
    await expect(useCase.execute(templateId)).resolves.toEqual({
      templateId,
      templateStatus: 'DRAFT',
      revision: gemstoneLayoutRevision([group]),
      groups: [{ ...group, name: undefined, selectionMode: 'INDEPENDENT' }],
      compatibilities: [
        {
          templateVariantId: 'v1',
          gemstoneGroupId: 'g-main',
          gemstoneOptionIds: ['o1', 'o2'],
          revision: compatibilityRevision(['o2', 'o1']),
        },
        {
          templateVariantId: 'v2',
          gemstoneGroupId: 'g-main',
          gemstoneOptionIds: [],
          revision: compatibilityRevision([]),
        },
      ],
    });
  });

  it('answers 404 for an unknown template', async () => {
    repository.findTemplateById.mockResolvedValue(undefined);
    const useCase = new GetAdminGemstoneLayoutUseCase(
      repository as unknown as CatalogRepository,
    );
    await expect(useCase.execute(templateId)).rejects.toThrow(
      NotFoundException,
    );
  });

  describe('replace', () => {
    const useCase = () =>
      new ReplaceGemstoneLayoutUseCase(
        repository as unknown as CatalogRepository,
        cache as unknown as CatalogReadCache,
      );

    it('validates, replaces, refreshes the catalog cache and returns the new layout', async () => {
      repository.replaceGemstoneLayout.mockResolvedValue([group]);
      const res = await useCase().execute({
        actor,
        templateId,
        expectedRevision: gemstoneLayoutRevision([]),
        groups: [{ code: 'MAIN', isRequired: true, slots: [{}] }],
      });
      expect(repository.replaceGemstoneLayout).toHaveBeenCalledWith(
        templateId,
        gemstoneLayoutRevision([]),
        [
          {
            code: 'MAIN',
            isRequired: true,
            sequenceNo: 1,
            slots: [
              {
                code: 'GEM_SLOT_MAIN_1',
                slotIndex: 1,
                glbNodeName: 'GEM_SLOT_MAIN_1',
              },
            ],
          },
        ],
      );
      expect(cache.invalidate).toHaveBeenCalled();
      expect(res.revision).toBe(gemstoneLayoutRevision([group]));
    });

    it('answers 400 GEMSTONE_LAYOUT_INVALID:<field> without writing', async () => {
      await expect(
        useCase().execute({
          actor,
          templateId,
          expectedRevision: gemstoneLayoutRevision([]),
          groups: [{ code: 'MAIN', slots: [] }],
        }),
      ).rejects.toThrow(
        new BadRequestException('GEMSTONE_LAYOUT_INVALID:groups[0].slots'),
      );
      await expect(
        useCase().execute({
          actor,
          templateId,
          expectedRevision: 'x',
          groups: [],
        }),
      ).rejects.toThrow('GEMSTONE_LAYOUT_INVALID:expectedRevision');
      expect(repository.replaceGemstoneLayout).not.toHaveBeenCalled();
      expect(cache.invalidate).not.toHaveBeenCalled();
    });
  });
});

describe('UpdateCompatibilitiesUseCase group ownership', () => {
  const repository = {
    findTemplateVariantById: jest.fn(),
    findGemstoneGroupTemplateId: jest.fn(),
    updateCompatibilities: jest.fn(),
  };
  const cache = { invalidate: jest.fn() };
  const request = {
    templateVariantId: 'v1',
    gemstoneGroupId: 'g-other',
    gemstoneOptionIds: ['o1'],
  };

  beforeEach(() => {
    jest.resetAllMocks();
    repository.findTemplateVariantById.mockResolvedValue({
      id: 'v1',
      ringTemplateId: 't1',
    });
    repository.updateCompatibilities.mockResolvedValue({
      gemstoneOptionIds: ['o1'],
      revision: 'r',
    });
  });

  it('refuses a group of another template with 404 GEMSTONE_GROUP_NOT_IN_TEMPLATE', async () => {
    repository.findGemstoneGroupTemplateId.mockResolvedValue('t2');
    const useCase = new UpdateCompatibilitiesUseCase(
      repository as unknown as CatalogRepository,
      cache as unknown as CatalogReadCache,
    );
    await expect(useCase.execute(request)).rejects.toThrow(
      new NotFoundException('GEMSTONE_GROUP_NOT_IN_TEMPLATE'),
    );
    expect(repository.updateCompatibilities).not.toHaveBeenCalled();
  });

  it('writes the set for a group of the same template, DRAFT included', async () => {
    repository.findGemstoneGroupTemplateId.mockResolvedValue('t1');
    const useCase = new UpdateCompatibilitiesUseCase(
      repository as unknown as CatalogRepository,
      cache as unknown as CatalogReadCache,
    );
    await expect(useCase.execute(request)).resolves.toMatchObject({
      allowedOptionIds: ['o1'],
    });
  });
});
