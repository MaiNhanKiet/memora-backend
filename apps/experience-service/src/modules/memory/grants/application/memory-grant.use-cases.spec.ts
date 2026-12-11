import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { EnqueueNotificationUseCase } from '../../../platform/notifications/application/enqueue-notification.use-case';
import { MEMORY_PIN_RESET_OTP } from '../../cards/application/memory-pin-reset-otp.port';
import {
  MEMORY_CARD_REPOSITORY,
  type MemoryCardWithGrantsRecord,
} from '../../cards/application/memory-card.repository';
import { PinHasher } from '../../cards/application/pin-hasher';
import {
  MEMORY_CONTENT_REPOSITORY,
  type MemoryContentRecord,
} from '../../contents/application/memory-content.repository';
import { MEMORY_STORAGE_PORT } from '../../contents/application/memory-storage.port';
import {
  MEMORY_UNLOCK_STORE,
  MemoryPinUnlock,
} from '../../shared/pin-unlock/application/memory-pin-unlock.service';
import { AR_TARGET_SIGNER } from '../../cards/application/ar-target-signer.port';
import {
  MEMORY_GRANT_REPOSITORY,
  type MemoryAccessGrantWithCardRecord,
} from './memory-grant.repository';
import {
  CreateAccessGrantUseCase,
  GetMemoryBySessionUseCase,
  RedeemInvitationUseCase,
} from './memory-grant.use-cases';
import { MemoryCardTemplateReader } from '../../templates/application/memory-card-template.reader';
import { AR_FRAME_MATCHER } from '../../ar-scan/application/ar-frame-matcher.port';
import { RING_DISPLAY_READER } from '../../ar-scan/application/ring-display-reader.port';
import {
  ArScanCardAccessUseCase,
  ScanMemoryArUseCase,
} from '../../ar-scan/application/ar-scan.use-cases';

describe('MemoryGrant UseCases', () => {
  let createAccessGrantUseCase: CreateAccessGrantUseCase;
  let redeemInvitationUseCase: RedeemInvitationUseCase;
  let getMemoryBySessionUseCase: GetMemoryBySessionUseCase;
  let scanMemoryArUseCase: ScanMemoryArUseCase;
  let arScanAccessUseCase: ArScanCardAccessUseCase;
  const mockFrameMatcher = { match: jest.fn() };
  const mockRingDisplay = { read: jest.fn() };

  const mockGrantRepository = {
    createGrant: jest.fn(),
    listGrantsByCardId: jest.fn(),
    findGrantById: jest.fn(),
    findByTokenHash: jest.fn(),
    findSessionByHash: jest.fn(),
    revokeGrant: jest.fn(),
    markAccepted: jest.fn(),
    updateLastAccessed: jest.fn(),
  };

  const mockCardRepository = {
    findById: jest.fn(),
    applyPinVerification: jest.fn(),
    listArScanTargets: jest.fn(),
  };

  const mockContentRepository = {
    listContentsByCardId: jest.fn(),
  };

  const mockStoragePort = {
    presignGetUrl: jest
      .fn()
      .mockResolvedValue('https://storage.memora.vn/sample.jpg'),
  };

  const mockPinHasher = {
    verify: jest.fn(),
  };
  const mockOtp = { issueInvitation: jest.fn(), consumeInvitation: jest.fn() };
  const mockNotifications = { execute: jest.fn() };
  const invitationProof = {
    challengeId: '66666666-6666-4666-8666-666666666666',
    otp: '123456',
  };
  const unlockBindings = new Map<string, string>();
  const unlockStore = {
    save: jest.fn((key: string, binding: string) =>
      unlockBindings.set(key, binding),
    ),
    read: jest.fn((key: string) => unlockBindings.get(key) ?? null),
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

  const sampleGrant: MemoryAccessGrantWithCardRecord = {
    id: '55555555-5555-4555-8555-555555555555',
    memoryCardId: sampleCard.id,
    granteeEmail: 'friend@memora.vn',
    status: 'PENDING',
    inviteExpiresAt: new Date(Date.now() + 7 * 86400 * 1000),
    createdAt: new Date('2026-01-01T00:00:00Z'),
    card: sampleCard,
  };

  const mockTemplateReader = { forCard: jest.fn(), forCards: jest.fn() };

  beforeEach(async () => {
    unlockBindings.clear();
    jest.clearAllMocks();
    mockTemplateReader.forCard.mockResolvedValue(undefined);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CreateAccessGrantUseCase,
        RedeemInvitationUseCase,
        GetMemoryBySessionUseCase,
        ScanMemoryArUseCase,
        ArScanCardAccessUseCase,
        { provide: AR_FRAME_MATCHER, useValue: mockFrameMatcher },
        { provide: RING_DISPLAY_READER, useValue: mockRingDisplay },
        { provide: MEMORY_GRANT_REPOSITORY, useValue: mockGrantRepository },
        { provide: MEMORY_CARD_REPOSITORY, useValue: mockCardRepository },
        { provide: MEMORY_CONTENT_REPOSITORY, useValue: mockContentRepository },
        { provide: MEMORY_STORAGE_PORT, useValue: mockStoragePort },
        { provide: PinHasher, useValue: mockPinHasher },
        { provide: MEMORY_PIN_RESET_OTP, useValue: mockOtp },
        {
          provide: AR_TARGET_SIGNER,
          useValue: { sign: jest.fn().mockResolvedValue(undefined) },
        },
        { provide: EnqueueNotificationUseCase, useValue: mockNotifications },
        {
          provide: ConfigService,
          useValue: { get: () => 'https://memory.test' },
        },
        MemoryPinUnlock,
        { provide: MEMORY_UNLOCK_STORE, useValue: unlockStore },
        { provide: MemoryCardTemplateReader, useValue: mockTemplateReader },
      ],
    }).compile();

    createAccessGrantUseCase = module.get<CreateAccessGrantUseCase>(
      CreateAccessGrantUseCase,
    );
    redeemInvitationUseCase = module.get<RedeemInvitationUseCase>(
      RedeemInvitationUseCase,
    );
    getMemoryBySessionUseCase = module.get<GetMemoryBySessionUseCase>(
      GetMemoryBySessionUseCase,
    );
    scanMemoryArUseCase = module.get(ScanMemoryArUseCase);
    arScanAccessUseCase = module.get(ArScanCardAccessUseCase);
  });

  describe('CreateAccessGrantUseCase', () => {
    it('rejects invitations while the owner card is pending', async () => {
      mockCardRepository.findById.mockResolvedValue({
        ...sampleCard,
        status: 'PENDING',
      });

      await expect(
        createAccessGrantUseCase.execute({
          actor: sampleActor,
          cardId: sampleCard.id,
          granteeEmail: sampleGrant.granteeEmail,
        }),
      ).rejects.toThrow('Memory card must be ACTIVE');
      expect(mockGrantRepository.createGrant).not.toHaveBeenCalled();
    });

    it('should create an access grant and return secure invitation token', async () => {
      mockCardRepository.findById.mockResolvedValue(sampleCard);
      mockGrantRepository.createGrant.mockResolvedValue(sampleGrant);

      const res = await createAccessGrantUseCase.execute({
        actor: sampleActor,
        cardId: sampleCard.id,
        granteeEmail: 'friend@memora.vn',
        ttlDays: 7,
      });

      expect(res.grantId).toBe(sampleGrant.id);
      expect(res.invitationToken).toBeDefined();
      expect(res.inviteUrl).toContain('/memory/redeem?token=');
      expect(mockNotifications.execute).toHaveBeenCalledWith(
        expect.objectContaining({
          recipientEmail: sampleGrant.granteeEmail,
          dedupeKey: `memory-invitation:${sampleGrant.id}`,
        }),
      );
      expect(mockGrantRepository.createGrant).toHaveBeenCalled();
    });

    it('should throw ForbiddenException if actor is not the card owner', async () => {
      mockCardRepository.findById.mockResolvedValue({
        ...sampleCard,
        ownerCustomerIdentityId: 'other-identity-id',
      });

      await expect(
        createAccessGrantUseCase.execute({
          actor: sampleActor,
          cardId: sampleCard.id,
          granteeEmail: 'friend@memora.vn',
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('RedeemInvitationUseCase', () => {
    it('sends verification only to the address on the grant', async () => {
      mockGrantRepository.findByTokenHash.mockResolvedValue(sampleGrant);
      await redeemInvitationUseCase.requestChallenge({
        invitationToken: 'test-token',
      });
      expect(mockOtp.issueInvitation).toHaveBeenCalledWith(
        expect.objectContaining({
          grantId: sampleGrant.id,
          granteeEmail: sampleGrant.granteeEmail,
        }),
      );
    });

    it('does not accept an invitation when OTP verification fails', async () => {
      mockGrantRepository.findByTokenHash.mockResolvedValue(sampleGrant);
      mockOtp.consumeInvitation.mockRejectedValueOnce(new ForbiddenException());
      await expect(
        redeemInvitationUseCase.execute({
          invitationToken: 'test-token',
          ...invitationProof,
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(mockGrantRepository.markAccepted).not.toHaveBeenCalled();
    });

    it('should activate grant and return accessSessionId', async () => {
      mockGrantRepository.findByTokenHash.mockResolvedValue(sampleGrant);
      mockGrantRepository.markAccepted.mockResolvedValue({
        ...sampleGrant,
        status: 'ACTIVE',
        acceptedAt: new Date(),
      });

      const res = await redeemInvitationUseCase.execute({
        invitationToken: 'test-token',
        ...invitationProof,
        actor: sampleActor,
      });

      expect(res.accessSessionId).not.toBe(sampleGrant.id);
      expect(res).not.toHaveProperty('expiresAt');
      expect(res.requiresPin).toBe(false);
      expect(mockGrantRepository.markAccepted).toHaveBeenCalledWith(
        sampleGrant.id,
        expect.stringMatching(/^[a-f0-9]{64}$/),
        expect.stringMatching(/^[a-f0-9]{64}$/),
      );
    });
  });

  it('rejects an invitation once it has been used', async () => {
    mockGrantRepository.findByTokenHash.mockResolvedValue({
      ...sampleGrant,
      status: 'ACTIVE',
    });

    await expect(
      redeemInvitationUseCase.execute({
        invitationToken: 'test-token',
        ...invitationProof,
      }),
    ).rejects.toThrow(ForbiddenException);

    expect(mockGrantRepository.markAccepted).not.toHaveBeenCalled();
  });

  it('rejects redemption when another request claims the pending grant first', async () => {
    mockGrantRepository.findByTokenHash.mockResolvedValue(sampleGrant);
    mockGrantRepository.markAccepted.mockResolvedValue(undefined);

    await expect(
      redeemInvitationUseCase.execute({
        invitationToken: 'test-token',
        ...invitationProof,
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  describe('GetMemoryBySessionUseCase', () => {
    it('binds an unlock token to the same PIN, grant, and session', async () => {
      const grant = {
        ...sampleGrant,
        status: 'ACTIVE',
        card: { ...sampleCard, pinHash: 'pin-v1' },
      };
      mockGrantRepository.findSessionByHash.mockResolvedValue(grant);
      mockGrantRepository.updateLastAccessed.mockResolvedValue(true);
      mockContentRepository.listContentsByCardId.mockResolvedValue([]);
      mockPinHasher.verify.mockResolvedValue(true);
      mockCardRepository.applyPinVerification.mockResolvedValue({
        kind: 'verified',
      });

      const unlocked = await getMemoryBySessionUseCase.unlockContents({
        accessSessionId: sampleGrant.id,
        pin: '1234',
      });
      expect(unlocked.expiresInSeconds).toBe(900);
      expect(unlockStore.save).toHaveBeenCalledWith(
        expect.not.stringMatching(unlocked.unlockToken),
        expect.any(String),
        900,
      );
      const request = {
        accessSessionId: sampleGrant.id,
        unlockToken: unlocked.unlockToken,
      };
      await expect(
        getMemoryBySessionUseCase.execute(request),
      ).resolves.toMatchObject({ cardId: sampleCard.id });
      await expect(
        getMemoryBySessionUseCase.execute({
          ...request,
          accessSessionId: sampleCard.id,
        }),
      ).rejects.toThrow('MEMORY_UNLOCK_REQUIRED');
      mockGrantRepository.findSessionByHash.mockResolvedValue({
        ...grant,
        card: { ...grant.card, pinHash: 'pin-v2' },
      });
      await expect(getMemoryBySessionUseCase.execute(request)).rejects.toThrow(
        'MEMORY_UNLOCK_REQUIRED',
      );
      mockGrantRepository.findSessionByHash.mockResolvedValue({
        ...grant,
        status: 'REVOKED',
      });
      await expect(getMemoryBySessionUseCase.execute(request)).rejects.toThrow(
        ForbiddenException,
      );
    });
    it('denies a session after its grant has been revoked', async () => {
      mockGrantRepository.findSessionByHash.mockResolvedValue({
        ...sampleGrant,
        status: 'REVOKED',
      });

      await expect(
        getMemoryBySessionUseCase.execute({ accessSessionId: sampleGrant.id }),
      ).rejects.toThrow(ForbiddenException);

      expect(mockContentRepository.listContentsByCardId).not.toHaveBeenCalled();
    });

    it('can open an active session even after the invitation expires', async () => {
      mockGrantRepository.findSessionByHash.mockResolvedValue({
        ...sampleGrant,
        status: 'ACTIVE',
        inviteExpiresAt: new Date(Date.now() - 31 * 86400000),
      });
      mockGrantRepository.updateLastAccessed.mockResolvedValue(true);

      const contentRecord: MemoryContentRecord = {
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
      mockContentRepository.listContentsByCardId.mockResolvedValue([
        contentRecord,
      ]);

      const res = await getMemoryBySessionUseCase.execute({
        accessSessionId: sampleGrant.id,
      });

      expect(res.cardId).toBe(sampleCard.id);
      expect(res.items.length).toBe(1);
      expect(res.items[0].assetUrl).toBe(
        'https://storage.memora.vn/sample.jpg',
      );
      expect(mockStoragePort.presignGetUrl).toHaveBeenCalledWith(
        contentRecord.assetKey,
        900,
      );
      expect(mockGrantRepository.updateLastAccessed).toHaveBeenCalledWith(
        sampleGrant.id,
      );
    });

    it('returns the card template to the web recipient', async () => {
      const template = {
        id: '99999999-9999-4999-8999-999999999999',
        code: 'ROMANTIC_ROSE',
        name: 'Romantic rose',
        theme: {
          primaryColor: '#B5546A',
          backgroundColor: '#FFF6F7',
          textColor: '#2B2B2B',
          frameStyle: 'NONE' as const,
        },
      };
      mockGrantRepository.findSessionByHash.mockResolvedValue({
        ...sampleGrant,
        status: 'ACTIVE',
        card: { ...sampleCard, templateId: template.id },
      });
      mockGrantRepository.updateLastAccessed.mockResolvedValue(true);
      mockContentRepository.listContentsByCardId.mockResolvedValue([]);
      mockTemplateReader.forCard.mockResolvedValue(template);

      const res = await getMemoryBySessionUseCase.execute({
        accessSessionId: sampleGrant.id,
      });

      expect(mockTemplateReader.forCard).toHaveBeenCalledWith(
        expect.objectContaining({ templateId: template.id }),
      );
      expect(res.template).toEqual(template);
    });
  });

  describe('AR scan (public ring scan)', () => {
    const arCard = {
      ...sampleCard,
      pinHash: 'pin-v1',
      arTargetAssetKey: `personalization/ar/${sampleCard.ringItemId}/${sampleCard.ringItemId}/target.png`,
    };
    const frame = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);

    it('opens a scan session for the matched card; the PIN still guards it', async () => {
      mockCardRepository.listArScanTargets.mockResolvedValue([arCard]);
      mockFrameMatcher.match.mockResolvedValue({
        matched: true,
        targetId: arCard.id,
        confidence: 0.8,
        quad: [1, 2, 3, 4, 5, 6, 7, 8],
        frameWidth: 1280,
        frameHeight: 960,
        checkerVersion: 'ar-sift-1',
      });
      const ring = {
        ringItemId: arCard.ringItemId,
        ringTemplateId: 'template-1',
        materialName: 'Bạc 925',
        targetSize: 13,
        gemstones: [],
        personalizationPackage: 'FINGERPRINT',
      };
      mockRingDisplay.read.mockResolvedValue(ring);
      const scanned = await scanMemoryArUseCase.execute({ frame });
      // AR scan 3D: the ring is shown before the PIN, read for the matched card's ring item.
      expect(mockRingDisplay.read).toHaveBeenCalledWith(arCard.ringItemId);
      expect(scanned.ring).toEqual(ring);
      expect(mockFrameMatcher.match).toHaveBeenCalledWith(frame, [
        { id: arCard.id, arTargetAssetKey: arCard.arTargetAssetKey },
      ]);
      expect(scanned).toMatchObject({ matched: true, confidence: 0.8 });
      expect(scanned.scanToken).toMatch(/^[a-f0-9]{64}$/);
      expect(JSON.stringify(scanned)).not.toContain(arCard.id);
      const scanToken = scanned.scanToken ?? '';

      mockCardRepository.findById.mockResolvedValue(arCard);
      mockContentRepository.listContentsByCardId.mockResolvedValue([]);
      await expect(
        arScanAccessUseCase.getContents({ scanToken }),
      ).rejects.toThrow('MEMORY_UNLOCK_REQUIRED');
      // A scan token is not an unlock token, and an unlock token is not a scan token.
      await expect(
        arScanAccessUseCase.getContents({ scanToken, unlockToken: scanToken }),
      ).rejects.toThrow('MEMORY_UNLOCK_REQUIRED');

      mockPinHasher.verify.mockResolvedValue(true);
      mockCardRepository.applyPinVerification.mockResolvedValue({
        kind: 'verified',
      });
      const unlocked = await arScanAccessUseCase.unlockContents({
        scanToken,
        pin: '1234',
      });
      await expect(
        arScanAccessUseCase.getContents({
          scanToken,
          unlockToken: unlocked.unlockToken,
        }),
      ).resolves.toMatchObject({ cardId: arCard.id });
      await expect(
        arScanAccessUseCase.getContents({
          scanToken: unlocked.unlockToken,
          unlockToken: unlocked.unlockToken,
        }),
      ).rejects.toThrow('AR_SCAN_SESSION_NOT_FOUND');
      // The unlock belongs to this scan session only.
      const other = await scanMemoryArUseCase.execute({ frame });
      await expect(
        arScanAccessUseCase.getContents({
          scanToken: other.scanToken ?? '',
          unlockToken: unlocked.unlockToken,
        }),
      ).rejects.toThrow('MEMORY_UNLOCK_REQUIRED');
      mockCardRepository.findById.mockResolvedValue({
        ...arCard,
        status: 'SUSPENDED',
      });
      await expect(
        arScanAccessUseCase.getContents({
          scanToken,
          unlockToken: unlocked.unlockToken,
        }),
      ).rejects.toThrow('AR_SCAN_SESSION_NOT_FOUND');
    });

    it('answers not matched without a session, and skips the worker with no targets', async () => {
      mockCardRepository.listArScanTargets.mockResolvedValue([arCard]);
      mockFrameMatcher.match.mockResolvedValue({
        matched: false,
        quad: [],
        frameWidth: 640,
        frameHeight: 480,
        checkerVersion: 'ar-sift-1',
      });
      await expect(scanMemoryArUseCase.execute({ frame })).resolves.toEqual({
        matched: false,
        quad: [],
        frameWidth: 640,
        frameHeight: 480,
      });
      expect(unlockStore.save).not.toHaveBeenCalled();

      mockFrameMatcher.match.mockClear();
      mockCardRepository.listArScanTargets.mockResolvedValue([]);
      await expect(
        scanMemoryArUseCase.execute({ frame }),
      ).resolves.toMatchObject({ matched: false });
      expect(mockFrameMatcher.match).not.toHaveBeenCalled();
      await expect(
        scanMemoryArUseCase.execute({ frame: new Uint8Array() }),
      ).rejects.toThrow('AR_FRAME_INVALID');
      await expect(
        arScanAccessUseCase.unlockContents({ scanToken: 'nope', pin: '1234' }),
      ).rejects.toThrow('AR_SCAN_SESSION_NOT_FOUND');
    });
  });
});
