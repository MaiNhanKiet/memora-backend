import { ForbiddenException } from '@nestjs/common';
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

describe('MemoryContent UseCases', () => {
  let listCardContentsUseCase: ListCardContentsUseCase;
  let updateCardContentsUseCase: UpdateCardContentsUseCase;
  let initiateMediaUploadUseCase: InitiateMediaUploadUseCase;

  const mockContentRepository = {
    readOwnerContents: jest.fn(),
    replaceContents: jest.fn(),
  };
  const mockEligibility = { check: jest.fn() };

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
        { provide: PinHasher, useValue: mockPinHasher },
        MemoryPinUnlock,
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
    });
  });
});
