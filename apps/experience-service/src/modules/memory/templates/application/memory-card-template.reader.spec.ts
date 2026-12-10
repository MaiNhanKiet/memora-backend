import type { MemoryStoragePort } from '../../contents/application/memory-storage.port';
import { MemoryCardTemplateReader } from './memory-card-template.reader';
import type {
  MemoryTemplateRecord,
  MemoryTemplateRepository,
} from './memory-template.repository';

/** MK-04: the card view of a template carries the card's pinned version and signature flag. */
describe('MemoryCardTemplateReader', () => {
  const template: MemoryTemplateRecord = {
    id: '99999999-9999-4999-8999-999999999999',
    code: 'SWEET_RIBBON',
    name: 'Những điều ngọt ngào',
    status: 'ACTIVE',
    sortOrder: 1,
    theme: {
      primaryColor: '#895451',
      backgroundColor: '#F7EFE5',
      textColor: '#6B5442',
      frameStyle: 'NONE',
    },
    sampleSections: [],
    kitTemplateId: 'sweet-ribbon',
    templateVersion: 3,
    createdByUserId: '11111111-1111-4111-8111-111111111111',
    updatedByUserId: '11111111-1111-4111-8111-111111111111',
    createdAt: new Date('2026-12-10T00:00:00Z'),
    updatedAt: new Date('2026-12-10T00:00:00Z'),
  };
  const templates = {
    findById: jest.fn().mockResolvedValue(template),
    findByIds: jest.fn().mockResolvedValue([template]),
  };
  const storage = { presignGetUrl: jest.fn() };
  const artwork = {
    svgUrl: 'https://storage.memora.style/fingerprint.svg',
    kind: 'FINGERPRINT' as const,
    expiresAt: '2026-12-11T00:15:00.000Z',
  };
  const signer = { sign: jest.fn().mockResolvedValue(artwork) };
  const reader = new MemoryCardTemplateReader(
    templates as unknown as MemoryTemplateRepository,
    storage as unknown as MemoryStoragePort,
    signer,
  );

  it('returns each card its own pinned version, keyed by card id', async () => {
    const views = await reader.forCards([
      {
        id: 'card-old',
        templateId: template.id,
        templateVersion: 1,
        signatureVisible: true,
      },
      { id: 'card-new', templateId: template.id, signatureVisible: false },
      { id: 'card-plain', signatureVisible: false },
    ]);

    expect(templates.findByIds).toHaveBeenCalledWith([template.id]);
    expect(views.get('card-old')).toMatchObject({
      kitTemplateId: 'sweet-ribbon',
      templateVersion: 1,
      signatureVisible: true,
    });
    // A card chosen before the pin existed falls back to the current version.
    expect(views.get('card-new')).toMatchObject({
      templateVersion: 3,
      signatureVisible: false,
    });
    expect(views.has('card-plain')).toBe(false);
  });

  it('reads one card the same way', async () => {
    await expect(
      reader.forCard({
        templateId: template.id,
        templateVersion: 2,
        signatureVisible: true,
      }),
    ).resolves.toMatchObject({ templateVersion: 2, signatureVisible: true });
    await expect(
      reader.forCard({ signatureVisible: false }),
    ).resolves.toBeUndefined();
  });

  it('MK-SIG: one card carries the signed engraving artwork, lists do not', async () => {
    signer.sign.mockClear();
    await expect(
      reader.forCard({
        ringItemId: 'ring-1',
        templateId: template.id,
        signatureVisible: true,
      }),
    ).resolves.toMatchObject({ signatureArtwork: artwork });
    expect(signer.sign).toHaveBeenCalledWith('ring-1');

    signer.sign.mockClear();
    const views = await reader.forCards([
      {
        id: 'card',
        ringItemId: 'ring-1',
        templateId: template.id,
        signatureVisible: true,
      },
    ]);
    expect(views.get('card')).not.toHaveProperty('signatureArtwork');
    expect(signer.sign).not.toHaveBeenCalled();
  });

  it('MK-SIG: no artwork leaves the view without it', async () => {
    signer.sign.mockResolvedValueOnce(undefined);
    const view = await reader.forCard({
      ringItemId: 'ring-2',
      templateId: template.id,
      signatureVisible: true,
    });
    expect(view).not.toHaveProperty('signatureArtwork');
  });
});
