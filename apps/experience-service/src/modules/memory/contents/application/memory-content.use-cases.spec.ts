import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  MEMORY_CARD_REPOSITORY,
  type MemoryCardWithGrantsRecord,
} from '../../cards/application/memory-card.repository';
import { PinHasher } from '../../cards/application/pin-hasher';
import {
  MEMORY_UNLOCK_STORE,
  MemoryPinUnlock,
} from '../../shared/pin-unlock/application/memory-pin-unlock.service';
import {
  MEMORY_CONTENT_REPOSITORY,
  type MemoryContentRecord,
} from './memory-content.repository';
import {
  InitiateMediaUploadUseCase,
  ListCardContentsUseCase,
  UpdateCardContentsUseCase,
} from './memory-content.use-cases';
import { MEMORY_STORAGE_PORT } from './memory-storage.port';
import { MEMORY_CONTENT_ELIGIBILITY } from './memory-content-eligibility.port';
import { MemoryCardTemplateReader } from '../../templates/application/memory-card-template.reader';
import { MEMORY_TEMPLATE_REPOSITORY } from '../../templates/application/memory-template.repository';

describe('MemoryContent UseCases', () => {
  let listCardContentsUseCase: ListCardContentsUseCase;
  let updateCardContentsUseCase: UpdateCardContentsUseCase;
  let initiateMediaUploadUseCase: InitiateMediaUploadUseCase;

  const mockContentRepository = {
    readOwnerContents: jest.fn(),
    replaceContents: jest.fn(),
    listContentsByCardId: jest.fn(),
  };
  const mockTemplateReader = {
    forCard: jest.fn(),
    forCards: jest.fn(),
  };
  const mockEligibility = { check: jest.fn() };
  const mockTemplateRepository = { findById: jest.fn() };

  const mockCardRepository = {
    findById: jest.fn(),
    applyPinVerification: jest.fn(),
  };

  const mockStoragePort = {
    presignUploadUrl: jest.fn().mockResolvedValue({
      uploadUrl: 'https://storage.memora.vn/upload/signed',
      expiresAt: new Date('2026-01-01T01:00:00Z'),
    }),
    presignGetUrl: jest
      .fn()
      .mockResolvedValue('https://storage.memora.vn/get/signed'),
    checkObjectExists: jest.fn(),
    headObject: jest.fn(),
    deleteObject: jest.fn(),
    getBucketName: jest.fn().mockReturnValue('memora-memory'),
  };

  const mockPinHasher = {
    verify: jest.fn(),
  };

  const sampleActor = {
    userId: '11111111-1111-4111-8111-111111111111',
    customerIdentityId: '22222222-2222-4222-8222-222222222222',
  };

  const sampleCard: MemoryCardWithGrantsRecord = {
    id: '33333333-3333-4333-8333-333333333333',
    ringItemId: '44444444-4444-4444-8444-444444444444',
    ownerCustomerIdentityId: '22222222-2222-4222-8222-222222222222',
    ownerEmail: 'owner@memora.vn',
    status: 'ACTIVE',
    pinFailedAttempts: 0,
    signatureVisible: false,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    accessGrants: [],
  };

  const sampleContent: MemoryContentRecord = {
    id: '66666666-6666-4666-8666-666666666666',
    memoryCardId: sampleCard.id,
    contentType: 'IMAGE',
    title: 'Our Trip',
    assetKey: `memories/${sampleCard.id}/sample.jpg`,
    sortOrder: 0,
    status: 'ACTIVE',
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
  };

  beforeEach(async () => {
    mockStoragePort.checkObjectExists.mockResolvedValue(true);
    jest.clearAllMocks();
    mockEligibility.check.mockResolvedValue(true);
    mockContentRepository.listContentsByCardId.mockResolvedValue([]);
    mockStoragePort.headObject.mockResolvedValue({ contentType: 'image/jpeg' });
    mockTemplateReader.forCard.mockResolvedValue(undefined);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ListCardContentsUseCase,
        UpdateCardContentsUseCase,
        InitiateMediaUploadUseCase,
        {
          provide: MEMORY_CONTENT_REPOSITORY,
          useValue: mockContentRepository,
        },
        { provide: MEMORY_CARD_REPOSITORY, useValue: mockCardRepository },
        { provide: MEMORY_STORAGE_PORT, useValue: mockStoragePort },
        { provide: MEMORY_CONTENT_ELIGIBILITY, useValue: mockEligibility },
        {
          provide: MEMORY_TEMPLATE_REPOSITORY,
          useValue: mockTemplateRepository,
        },
        { provide: PinHasher, useValue: mockPinHasher },
        MemoryPinUnlock,
        { provide: MemoryCardTemplateReader, useValue: mockTemplateReader },
        {
          provide: MEMORY_UNLOCK_STORE,
          useValue: { save: jest.fn(), read: jest.fn() },
        },
      ],
    }).compile();

    listCardContentsUseCase = module.get<ListCardContentsUseCase>(
      ListCardContentsUseCase,
    );
    updateCardContentsUseCase = module.get<UpdateCardContentsUseCase>(
      UpdateCardContentsUseCase,
    );
    initiateMediaUploadUseCase = module.get<InitiateMediaUploadUseCase>(
      InitiateMediaUploadUseCase,
    );
  });

  describe('ListCardContentsUseCase', () => {
    it('should list contents with presigned URLs for card owner', async () => {
      mockCardRepository.findById.mockResolvedValue(sampleCard);
      mockContentRepository.readOwnerContents.mockResolvedValue({
        revision: '1710000000000000',
        items: [sampleContent],
      });

      const res = await listCardContentsUseCase.execute({
        actor: sampleActor,
        cardId: sampleCard.id,
      });

      expect(res.cardId).toBe(sampleCard.id);
      expect(res.revision).toBe('1710000000000000');
      expect(res.template).toBeUndefined();
      expect(res.items).toHaveLength(1);
      expect(res.items[0].assetUrl).toBe(
        'https://storage.memora.vn/get/signed',
      );
    });

    it('requires an unlock token when the card is PIN protected', async () => {
      mockCardRepository.findById.mockResolvedValue({
        ...sampleCard,
        pinHash: 'hash_1234',
      });

      await expect(
        listCardContentsUseCase.execute({
          actor: sampleActor,
          cardId: sampleCard.id,
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(mockContentRepository.readOwnerContents).not.toHaveBeenCalled();
    });
  });

  describe('UpdateCardContentsUseCase', () => {
    const expectedRevision = '1710000000000000';

    it('rejects editing before P1 and rejects a stale revision after P1', async () => {
      mockCardRepository.findById.mockResolvedValue(sampleCard);
      const request = {
        actor: sampleActor,
        cardId: sampleCard.id,
        expectedRevision,
        items: [],
      };
      mockEligibility.check.mockResolvedValueOnce(false);
      await expect(updateCardContentsUseCase.execute(request)).rejects.toThrow(
        'confirmed P1',
      );
      expect(mockContentRepository.replaceContents).not.toHaveBeenCalled();

      mockContentRepository.replaceContents.mockResolvedValueOnce(undefined);
      await expect(updateCardContentsUseCase.execute(request)).rejects.toThrow(
        'Memory contents changed',
      );
    });

    it('rejects a key issued for another Memory Card', async () => {
      mockCardRepository.findById.mockResolvedValue(sampleCard);

      await expect(
        updateCardContentsUseCase.execute({
          actor: sampleActor,
          cardId: sampleCard.id,
          expectedRevision,
          items: [
            {
              contentType: 'IMAGE',
              assetKey: 'memories/other-card/sample.jpg',
              sortOrder: 0,
            },
          ],
        }),
      ).rejects.toThrow('Media asset does not belong to this card');

      expect(mockContentRepository.replaceContents).not.toHaveBeenCalled();
    });

    it('should replace contents when owner submits valid items', async () => {
      mockCardRepository.findById.mockResolvedValue(sampleCard);
      mockContentRepository.replaceContents.mockResolvedValue({
        revision: '1710000000000001',
        items: [sampleContent],
      });

      const res = await updateCardContentsUseCase.execute({
        actor: sampleActor,
        cardId: sampleCard.id,
        expectedRevision,
        items: [
          {
            contentType: 'IMAGE',
            title: 'Our Trip',
            assetKey: `memories/${sampleCard.id}/sample.jpg`,
            sortOrder: 0,
          },
        ],
      });

      expect(res.success).toBe(true);
      expect(res.items).toHaveLength(1);
      expect(res.revision).toBe('1710000000000001');
    });

    it('rejects an unknown item status and passes HIDDEN through', async () => {
      mockCardRepository.findById.mockResolvedValue(sampleCard);
      const item = {
        contentType: 'TEXT' as const,
        textContent: 'hi',
        sortOrder: 0,
      };
      await expect(
        updateCardContentsUseCase.execute({
          actor: sampleActor,
          cardId: sampleCard.id,
          expectedRevision,
          items: [{ ...item, status: 'DELETED' as never }],
        }),
      ).rejects.toThrow('ACTIVE or HIDDEN');
      expect(mockContentRepository.replaceContents).not.toHaveBeenCalled();

      mockContentRepository.replaceContents.mockResolvedValue({
        revision: '1',
        items: [sampleContent],
      });
      await updateCardContentsUseCase.execute({
        actor: sampleActor,
        cardId: sampleCard.id,
        expectedRevision,
        items: [{ ...item, status: 'HIDDEN' }],
      });
      expect(mockContentRepository.replaceContents).toHaveBeenCalledWith(
        sampleCard.id,
        expect.anything(),
        expectedRevision,
        [expect.objectContaining({ status: 'HIDDEN' })],
      );
    });

    const updateWith = (
      items: Parameters<UpdateCardContentsUseCase['execute']>[0]['items'],
    ) =>
      updateCardContentsUseCase.execute({
        actor: sampleActor,
        cardId: sampleCard.id,
        expectedRevision,
        items,
      });
    const textItem = (sortOrder: number) => ({
      contentType: 'TEXT' as const,
      textContent: 'hi',
      sortOrder,
    });

    it('rejects more than 50 items with MEMORY_CONTENT_LIMIT_EXCEEDED', async () => {
      mockCardRepository.findById.mockResolvedValue(sampleCard);
      mockContentRepository.replaceContents.mockResolvedValue({
        revision: '1',
        items: [],
      });

      const fifty = Array.from({ length: 50 }, (_, i) => textItem(i));
      await expect(updateWith(fifty)).resolves.toMatchObject({
        success: true,
      });
      await expect(updateWith([...fifty, textItem(50)])).rejects.toThrow(
        new BadRequestException('MEMORY_CONTENT_LIMIT_EXCEEDED'),
      );
      expect(mockContentRepository.replaceContents).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['not JSON', '{theme'],
      ['an array', '["a"]'],
      ['a scalar', '42'],
      ['null', 'null'],
      ['over 8 KB', JSON.stringify({ text: 'ắ'.repeat(3000) })],
    ])(
      'rejects a layoutJson that is %s with 400 MEMORY_LAYOUT_INVALID',
      async (_label, layoutJson) => {
        mockCardRepository.findById.mockResolvedValue(sampleCard);
        await expect(
          updateWith([{ ...textItem(0), layoutJson }]),
        ).rejects.toThrow(new BadRequestException('MEMORY_LAYOUT_INVALID'));
        expect(mockContentRepository.replaceContents).not.toHaveBeenCalled();
      },
    );

    it('accepts a JSON object layout and an empty layout string', async () => {
      mockCardRepository.findById.mockResolvedValue(sampleCard);
      mockContentRepository.replaceContents.mockResolvedValue({
        revision: '1',
        items: [],
      });
      await updateWith([
        { ...textItem(0), layoutJson: '{"theme":"romantic"}' },
        { ...textItem(1), layoutJson: '' },
      ]);
      expect(mockContentRepository.replaceContents).toHaveBeenCalled();
    });

    it('rejects a new IMAGE item whose upload is a video (MEMORY_MEDIA_TYPE_MISMATCH)', async () => {
      mockCardRepository.findById.mockResolvedValue(sampleCard);
      mockStoragePort.headObject.mockResolvedValue({
        contentType: 'video/mp4',
      });

      await expect(
        updateWith([
          {
            contentType: 'IMAGE',
            assetKey: `memories/${sampleCard.id}/clip.mp4`,
            sortOrder: 0,
          },
        ]),
      ).rejects.toThrow(new BadRequestException('MEMORY_MEDIA_TYPE_MISMATCH'));
      expect(mockContentRepository.replaceContents).not.toHaveBeenCalled();
    });

    it('rejects a new media item whose object was not uploaded', async () => {
      mockCardRepository.findById.mockResolvedValue(sampleCard);
      mockStoragePort.headObject.mockResolvedValue(undefined);

      await expect(
        updateWith([
          {
            contentType: 'AUDIO',
            assetKey: `memories/${sampleCard.id}/voice.m4a`,
            sortOrder: 0,
          },
        ]),
      ).rejects.toThrow('Media asset has not been uploaded');
    });

    it('does not recheck the MIME type of an item that keeps its stored asset', async () => {
      mockCardRepository.findById.mockResolvedValue(sampleCard);
      // Legacy upload stored before the check, with a generic Content-Type.
      mockContentRepository.listContentsByCardId.mockResolvedValue([
        sampleContent,
      ]);
      mockStoragePort.headObject.mockResolvedValue({
        contentType: 'application/octet-stream',
      });
      mockContentRepository.replaceContents.mockResolvedValue({
        revision: '1',
        items: [sampleContent],
      });

      await updateWith([
        {
          contentType: 'IMAGE',
          assetKey: sampleContent.assetKey,
          sortOrder: 0,
        },
      ]);

      expect(mockStoragePort.headObject).not.toHaveBeenCalled();
      expect(mockStoragePort.checkObjectExists).toHaveBeenCalledWith(
        sampleContent.assetKey,
      );
      expect(mockContentRepository.replaceContents).toHaveBeenCalled();
    });

    it('should throw ForbiddenException if caller is not card owner', async () => {
      mockCardRepository.findById.mockResolvedValue({
        ...sampleCard,
        ownerCustomerIdentityId: 'other-owner',
      });

      await expect(
        updateCardContentsUseCase.execute({
          actor: sampleActor,
          cardId: sampleCard.id,
          expectedRevision,
          items: [],
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    describe('MK-05 field lengths of the card template', () => {
      const templateId = '99999999-9999-4999-8999-999999999999';
      const kitTemplate = {
        id: templateId,
        sampleSections: [
          { contentType: 'IMAGE', layoutJson: '{"slot":"photo_main"}' },
          {
            contentType: 'TEXT',
            layoutJson: '{"field":"title","maxLength":5}',
          },
          { contentType: 'TEXT', layoutJson: '{"field":"message"}' },
        ],
      };
      const save = (textContent: string, field: string) =>
        updateCardContentsUseCase.execute({
          actor: sampleActor,
          cardId: sampleCard.id,
          expectedRevision,
          items: [
            {
              contentType: 'TEXT',
              textContent,
              layoutJson: JSON.stringify({ field }),
              sortOrder: 0,
            },
          ],
        });

      beforeEach(() => {
        mockCardRepository.findById.mockResolvedValue({
          ...sampleCard,
          templateId,
        });
        mockTemplateRepository.findById.mockResolvedValue(kitTemplate);
        mockContentRepository.replaceContents.mockResolvedValue({
          revision: '2',
          items: [sampleContent],
        });
      });

      it('rejects a field longer than its maxLength with 400 MEMORY_FIELD_TOO_LONG:<field>', async () => {
        await expect(save('Chào bạn', 'title')).rejects.toThrow(
          new BadRequestException('MEMORY_FIELD_TOO_LONG:title'),
        );
        expect(mockContentRepository.replaceContents).not.toHaveBeenCalled();
      });

      it('counts characters after NFC, so decomposed Vietnamese is not longer', async () => {
        // "Ngọc!" is 5 characters in NFC but 6 code points in NFD; maxLength is 5.
        const decomposed = 'Ngọc!'.normalize('NFD');
        expect([...decomposed]).toHaveLength(6);
        await expect(save(decomposed, 'title')).resolves.toMatchObject({
          success: true,
        });
      });

      it('D3: keeps fields the template has no limit for or does not know', async () => {
        await expect(save('x'.repeat(300), 'message')).resolves.toMatchObject({
          success: true,
        });
        await expect(
          save('x'.repeat(300), 'oldTemplateField'),
        ).resolves.toMatchObject({ success: true });
      });

      it('does not check a card without template', async () => {
        mockCardRepository.findById.mockResolvedValue(sampleCard);
        await expect(save('x'.repeat(300), 'title')).resolves.toMatchObject({
          success: true,
        });
        expect(mockTemplateRepository.findById).not.toHaveBeenCalled();
      });
    });
  });

  describe('InitiateMediaUploadUseCase', () => {
    it('should return presigned upload URL and sanitized asset key', async () => {
      mockCardRepository.findById.mockResolvedValue(sampleCard);

      const res = await initiateMediaUploadUseCase.execute({
        actor: sampleActor,
        cardId: sampleCard.id,
        fileName: 'my photo!.jpg',
        contentType: 'image/jpeg',
        fileSize: 1024,
      });

      expect(res.uploadUrl).toBe('https://storage.memora.vn/upload/signed');
      expect(res.assetKey).toContain(`memories/${sampleCard.id}/`);
      expect(res.assetKey).toContain('my_photo_.jpg');
      expect(mockStoragePort.presignUploadUrl).toHaveBeenCalledWith(
        expect.any(String),
        'image/jpeg',
        900,
      );
    });

    it.each(['application/pdf', 'image/gif', 'text/html', ''])(
      'rejects the MIME type %p with 400 MEMORY_MEDIA_TYPE_NOT_ALLOWED',
      async (contentType) => {
        mockCardRepository.findById.mockResolvedValue(sampleCard);
        await expect(
          initiateMediaUploadUseCase.execute({
            actor: sampleActor,
            cardId: sampleCard.id,
            fileName: 'file.bin',
            contentType,
            fileSize: 1024,
          }),
        ).rejects.toThrow(
          new BadRequestException('MEMORY_MEDIA_TYPE_NOT_ALLOWED'),
        );
        expect(mockStoragePort.presignUploadUrl).not.toHaveBeenCalled();
      },
    );
  });
});
