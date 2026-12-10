import { BadRequestException, ConflictException } from '@nestjs/common';
import type { CatalogReadCache } from './catalog-read-cache.port';
import type { CatalogRepository } from './catalog.repository';
import { UpdateResizePoliciesUseCase } from './resize-policy.use-cases';
import type { TemplateAssetProbe } from './template-asset-probe';
import {
  PauseTemplateUseCase,
  PublishTemplateUseCase,
  ResumeTemplateUseCase,
} from './template.use-cases';
import { UpdateVariantUseCase } from './variant.use-cases';

/** Q5 and VS-01/VS-04 of docs/plans/active/catalog-variant-stop-selling.md. */
describe('template lifecycle and variant status use cases', () => {
  const templateId = '11111111-1111-4111-8111-111111111111';
  const now = new Date('2026-12-11T00:00:00Z');
  const template = (status: string) => ({
    id: templateId,
    code: 'BAR_001',
    name: 'Bar',
    status,
    glbAssetKey: 'templates/bar.glb',
    galleryImages: [
      { id: 'img', assetKey: 'k', sortOrder: 0, isPrimary: true },
    ],
    designSupportedPersonalizationPackages: [],
    createdAt: now,
    updatedAt: now,
  });
  const repository = {
    findTemplateById: jest.fn(),
    updateTemplate: jest.fn(),
    countSellableVariantsForTemplate: jest.fn(),
    findRequiredGroupsWithoutStones: jest.fn(),
    findTemplateVariantById: jest.fn(),
    updateVariant: jest.fn(),
    findResizePolicies: jest.fn(),
  };
  const cache = { invalidate: jest.fn(), read: jest.fn() };
  const probe = { isReachable: jest.fn() };
  const repo = repository as unknown as CatalogRepository;
  const readCache = cache as unknown as CatalogReadCache;
  const assetProbe = probe as unknown as TemplateAssetProbe;

  beforeEach(() => {
    jest.resetAllMocks();
    repository.countSellableVariantsForTemplate.mockResolvedValue(1);
    repository.findRequiredGroupsWithoutStones.mockResolvedValue([]);
    probe.isReachable.mockResolvedValue(true);
    repository.updateTemplate.mockImplementation(
      (_id: string, data: { status: string }) => template(data.status),
    );
  });

  describe('pause', () => {
    const pause = () => new PauseTemplateUseCase(repo, readCache);

    it('moves ACTIVE to PAUSED with the expectedUpdatedAt guard', async () => {
      repository.findTemplateById.mockResolvedValue(template('ACTIVE'));
      await expect(
        pause().execute({ templateId, expectedUpdatedAt: now.toISOString() }),
      ).resolves.toMatchObject({ status: 'PAUSED' });
      expect(repository.updateTemplate).toHaveBeenCalledWith(templateId, {
        status: 'PAUSED',
        expectedUpdatedAt: now,
      });
      expect(cache.invalidate).toHaveBeenCalled();
    });

    it('returns a PAUSED template unchanged', async () => {
      repository.findTemplateById.mockResolvedValue(template('PAUSED'));
      await expect(pause().execute({ templateId })).resolves.toMatchObject({
        status: 'PAUSED',
      });
      expect(repository.updateTemplate).not.toHaveBeenCalled();
    });

    it.each([
      ['DRAFT', 'TEMPLATE_NOT_ACTIVE'],
      ['ARCHIVED', 'TEMPLATE_ARCHIVED'],
    ])('refuses a %s template with %s', async (status, code) => {
      repository.findTemplateById.mockResolvedValue(template(status));
      await expect(pause().execute({ templateId })).rejects.toThrow(
        new ConflictException(code),
      );
    });
  });

  describe('resume', () => {
    const resume = () => new ResumeTemplateUseCase(repo, readCache, assetProbe);

    it('moves PAUSED back to ACTIVE without a new publish', async () => {
      repository.findTemplateById.mockResolvedValue(template('PAUSED'));
      await expect(resume().execute({ templateId })).resolves.toMatchObject({
        status: 'ACTIVE',
      });
    });

    it('applies the publish rules as 409 codes and stays PAUSED', async () => {
      repository.findTemplateById.mockResolvedValue(template('PAUSED'));
      repository.countSellableVariantsForTemplate.mockResolvedValue(0);
      await expect(resume().execute({ templateId })).rejects.toThrow(
        new ConflictException('TEMPLATE_NO_SELLABLE_VARIANT'),
      );
      expect(repository.updateTemplate).not.toHaveBeenCalled();
    });

    it('refuses a DRAFT template with TEMPLATE_NOT_PAUSED', async () => {
      repository.findTemplateById.mockResolvedValue(template('DRAFT'));
      await expect(resume().execute({ templateId })).rejects.toThrow(
        new ConflictException('TEMPLATE_NOT_PAUSED'),
      );
    });
  });

  it('PS-01/02: publish and resume refuse a required group without stones', async () => {
    repository.findRequiredGroupsWithoutStones.mockResolvedValue([
      'MAIN',
      'SIDE',
    ]);
    repository.findTemplateById.mockResolvedValue(template('DRAFT'));
    const publish = new PublishTemplateUseCase(repo, readCache, assetProbe);
    await expect(publish.execute({ templateId })).rejects.toThrow(
      new ConflictException('TEMPLATE_GEMSTONES_REQUIRED:MAIN,SIDE'),
    );
    repository.findTemplateById.mockResolvedValue(template('PAUSED'));
    const resume = new ResumeTemplateUseCase(repo, readCache, assetProbe);
    await expect(resume.execute({ templateId })).rejects.toThrow(
      new ConflictException('TEMPLATE_GEMSTONES_REQUIRED:MAIN,SIDE'),
    );
    expect(repository.updateTemplate).not.toHaveBeenCalled();
  });

  it('PS-03: publishes when no required group lacks stones', async () => {
    repository.findTemplateById.mockResolvedValue(template('DRAFT'));
    const publish = new PublishTemplateUseCase(repo, readCache, assetProbe);
    await expect(publish.execute({ templateId })).resolves.toMatchObject({
      status: 'ACTIVE',
    });
  });

  it('publish sends a PAUSED template to resume', async () => {
    repository.findTemplateById.mockResolvedValue(template('PAUSED'));
    const publish = new PublishTemplateUseCase(repo, readCache, assetProbe);
    await expect(publish.execute({ templateId })).rejects.toThrow(
      new ConflictException('TEMPLATE_PAUSED'),
    );
  });

  it('VS-01: a variant status is ACTIVE or INACTIVE only', async () => {
    repository.findTemplateVariantById.mockResolvedValue({ id: 'v-1' });
    const update = new UpdateVariantUseCase(repo, readCache);
    await expect(
      update.execute({ variantId: 'v-1', status: 'ARCHIVED' }),
    ).rejects.toThrow(new BadRequestException('VARIANT_STATUS_INVALID'));
    expect(repository.updateVariant).not.toHaveBeenCalled();
  });

  it('VS-04: resize limits of an ARCHIVED template are frozen', async () => {
    repository.findTemplateVariantById.mockResolvedValue({
      id: 'v-1',
      ringTemplateId: templateId,
    });
    repository.findTemplateById.mockResolvedValue(template('ARCHIVED'));
    const update = new UpdateResizePoliciesUseCase(repo, readCache);
    await expect(
      update.execute({ templateVariantId: 'v-1', maxUpDelta: 0 }),
    ).rejects.toThrow(new ConflictException('TEMPLATE_ARCHIVED'));
    expect(repository.updateVariant).not.toHaveBeenCalled();
  });
});
