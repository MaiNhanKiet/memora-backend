import { ConflictException } from '@nestjs/common';
import type { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type { PendingGlbRecord } from '../application/catalog.repository';
import { PrismaCatalogRepository } from './prisma-catalog.repository';

const TEMPLATE_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const STORED_REVISION = '7b1e2c4d-9a8f-4e3b-a1c2-d3e4f5a6b7c8';
const OTHER_REVISION = '0d9e8f7a-6b5c-4d3e-8f1a-2b3c4d5e6f70';

const upload: PendingGlbRecord = {
  revision: '11111111-2222-4333-8444-555555555555',
  assetKey: `templates/${TEMPLATE_ID}/models/new.glb`,
  sizeBytes: 1024,
  isValid: true,
  errors: [],
  nodeNames: ['SLOT_1'],
  suggestedMapping: [],
  uploadedByUserId: '99999999-9999-4999-8999-999999999999',
  uploadedAt: '2026-12-10T09:00:00.000Z',
};

function templateRow(pendingRevision?: string) {
  return {
    id: TEMPLATE_ID,
    code: 'T1',
    name: 'Ring',
    description: null,
    glb_asset_key: 'templates/x/models/current.glb',
    stone_layout: 'SOLITAIRE',
    design_supported_personalization_packages: [],
    gallery_images: [],
    status: 'ACTIVE',
    created_at: new Date('2026-12-01T00:00:00Z'),
    updated_at: new Date('2026-12-01T00:00:00Z'),
    mapping_version: 1,
    pending_glb: pendingRevision ? { revision: pendingRevision } : null,
  };
}

function setup(pendingRevision?: string) {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    ring_templates: {
      findUnique: jest.fn().mockResolvedValue(templateRow(pendingRevision)),
      update: jest.fn().mockResolvedValue(templateRow(upload.revision)),
    },
    gemstone_slots: { count: jest.fn().mockResolvedValue(0) },
  };
  const prisma = {
    $transaction: jest.fn((fn: (client: unknown) => Promise<unknown>) =>
      fn(tx),
    ),
  };
  return {
    tx,
    repository: new PrismaCatalogRepository(
      prisma as unknown as LegacyPrismaService,
    ),
  };
}

describe('PrismaCatalogRepository.savePendingGlb expectedPendingRevision (FE review 10/12 item 09)', () => {
  it.each([undefined, 'NONE'])(
    'stores the first pending GLB with expectedPendingRevision %s',
    async (expected) => {
      const { tx, repository } = setup();

      const saved = await repository.savePendingGlb(
        TEMPLATE_ID,
        upload,
        expected,
      );

      expect(saved.pendingGlb?.revision).toBe(upload.revision);
      expect(tx.ring_templates.update).toHaveBeenCalledTimes(1);
    },
  );

  it('requires the revision when a GLB is already pending', async () => {
    const { tx, repository } = setup(STORED_REVISION);

    await expect(
      repository.savePendingGlb(TEMPLATE_ID, upload),
    ).rejects.toThrow(
      new ConflictException(`GLB_PENDING_CHANGED:${STORED_REVISION}`),
    );
    expect(tx.ring_templates.update).not.toHaveBeenCalled();
  });

  it('rejects a stale revision and keeps the newer pending GLB', async () => {
    const { tx, repository } = setup(STORED_REVISION);

    await expect(
      repository.savePendingGlb(TEMPLATE_ID, upload, OTHER_REVISION),
    ).rejects.toThrow(
      new ConflictException(`GLB_PENDING_CHANGED:${STORED_REVISION}`),
    );
    expect(tx.ring_templates.update).not.toHaveBeenCalled();
  });

  it('rejects a revision when nothing is pending any more', async () => {
    const { tx, repository } = setup();

    await expect(
      repository.savePendingGlb(TEMPLATE_ID, upload, OTHER_REVISION),
    ).rejects.toThrow(new ConflictException('GLB_PENDING_CHANGED:NONE'));
    expect(tx.ring_templates.update).not.toHaveBeenCalled();
  });

  it('replaces the pending GLB when the revision matches', async () => {
    const { tx, repository } = setup(STORED_REVISION);

    await repository.savePendingGlb(TEMPLATE_ID, upload, STORED_REVISION);

    expect(tx.ring_templates.update).toHaveBeenCalledTimes(1);
  });

  it('checks the same rule when a DRAFT template applies the upload at once', async () => {
    const { tx, repository } = setup(STORED_REVISION);

    await expect(
      repository.applyTemplateGlb(TEMPLATE_ID, {
        assetKey: upload.assetKey,
        slotNodes: [],
        replacesPending: { expectedRevision: OTHER_REVISION },
      }),
    ).rejects.toThrow(
      new ConflictException(`GLB_PENDING_CHANGED:${STORED_REVISION}`),
    );
    expect(tx.gemstone_slots.count).not.toHaveBeenCalled();
    expect(tx.ring_templates.update).not.toHaveBeenCalled();
  });
});
