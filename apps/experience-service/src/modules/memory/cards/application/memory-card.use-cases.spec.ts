import {
  BadRequestException,
  ConflictException,
  ServiceUnavailableException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  ActivateCardUseCase,
  ProvisionMemoryCardUseCase,
} from './card-lifecycle.use-cases';
import {
  ChangePinUseCase,
  ResetPinUseCase,
  SetupPinUseCase,
} from './card-pin.use-cases';
import {
  GetCardByRingItemIdUseCase,
  GetCardDetailUseCase,
  ListMyCardsUseCase,
} from './card-query.use-cases';
import {
  MEMORY_CARD_REPOSITORY,
  type MemoryCardWithGrantsRecord,
} from './memory-card.repository';
import { MEMORY_ACTIVATION_ELIGIBILITY } from './memory-activation-eligibility.port';
import { AR_TARGET_SIGNER } from './ar-target-signer.port';
import { MEMORY_PROVISIONING_RING } from './memory-provisioning-ring.port';
import { MEMORY_PIN_RESET_OTP } from './memory-pin-reset-otp.port';
import { PinHasher } from './pin-hasher';
import { MemoryCardTemplateReader } from '../../templates/application/memory-card-template.reader';

describe('MemoryCard UseCases', () => {
  let listMyCardsUseCase: ListMyCardsUseCase;
  let getCardDetailUseCase: GetCardDetailUseCase;
  let activateCardUseCase: ActivateCardUseCase;
  let provisionMemoryCardUseCase: ProvisionMemoryCardUseCase;
  let getCardByRingItemIdUseCase: GetCardByRingItemIdUseCase;
  let setupPinUseCase: SetupPinUseCase;
  let changePinUseCase: ChangePinUseCase;
  let resetPinUseCase: ResetPinUseCase;

  const mockCardRepository = {
    listCardsByOwner: jest.fn(),
    findById: jest.fn(),
    findByRingItemId: jest.fn(),
    provisionCard: jest.fn(),
    activateCard: jest.fn(),
    setupPin: jest.fn(),
    resetVerifiedPin: jest.fn(),
    changeVerifiedPin: jest.fn(),
    applyPinVerification: jest.fn(),
  };

  const mockEligibility = {
    isEligible: jest.fn(),
    getHandoverOwner: jest.fn(),
    getHandoverCompletion: jest.fn(),
  };
  const cardTemplate = {
    id: '99999999-9999-4999-8999-999999999999',
    code: 'ROMANTIC_ROSE',
    name: 'Romantic rose',
    theme: {
      primaryColor: '#B5546A',
      backgroundColor: '#FFF6F7',
      textColor: '#2B2B2B',
      frameStyle: 'ROUNDED' as const,
    },
    backgroundUrl: 'https://storage.memora.vn/bg.webp',
  };
  const mockTemplateReader = {
    forCard: jest.fn(),
    forCards: jest.fn(),
  };
  const mockResetOtp = { issue: jest.fn(), consume: jest.fn() };
  const mockProvisioningRings = { find: jest.fn() };

  const mockPinHasher = {
    hash: jest
      .fn()
      .mockImplementation((pin: string) => Promise.resolve(`hash_${pin}`)),
    verify: jest
      .fn()
      .mockImplementation((hash: string, pin: string) =>
        Promise.resolve(hash === `hash_${pin}`),
      ),
  };

  const sampleActor = {
    userId: '11111111-1111-4111-8111-111111111111',
    customerIdentityId: '22222222-2222-4222-8222-222222222222',
  };

  const sampleCard: MemoryCardWithGrantsRecord = {
    id: '33333333-3333-4333-8333-333333333333',
    ringItemId: '44444444-4444-4444-8444-444444444444',
    ownerCustomerIdentityId: '22222222-2222-4222-8222-222222222222',
    ownerEmail: 'customer@memora.vn',
    status: 'PENDING',
    pinFailedAttempts: 0,
    signatureVisible: false,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    accessGrants: [],
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockTemplateReader.forCard.mockResolvedValue(undefined);
    mockTemplateReader.forCards.mockResolvedValue(new Map());
    mockEligibility.isEligible.mockReset().mockResolvedValue(true);
    mockEligibility.getHandoverCompletion
      .mockReset()
      .mockResolvedValue({ completed: false });
    mockProvisioningRings.find.mockReset();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ListMyCardsUseCase,
        GetCardDetailUseCase,
        ActivateCardUseCase,
        ProvisionMemoryCardUseCase,
        GetCardByRingItemIdUseCase,
        SetupPinUseCase,
        ChangePinUseCase,
        ResetPinUseCase,
        { provide: MEMORY_CARD_REPOSITORY, useValue: mockCardRepository },
        { provide: PinHasher, useValue: mockPinHasher },
        { provide: MEMORY_ACTIVATION_ELIGIBILITY, useValue: mockEligibility },
        { provide: MEMORY_PROVISIONING_RING, useValue: mockProvisioningRings },
        { provide: MEMORY_PIN_RESET_OTP, useValue: mockResetOtp },
        { provide: MemoryCardTemplateReader, useValue: mockTemplateReader },
        {
          provide: AR_TARGET_SIGNER,
          useValue: { sign: jest.fn().mockResolvedValue(undefined) },
        },
      ],
    }).compile();

    listMyCardsUseCase = module.get<ListMyCardsUseCase>(ListMyCardsUseCase);
    getCardDetailUseCase =
      module.get<GetCardDetailUseCase>(GetCardDetailUseCase);
    activateCardUseCase = module.get<ActivateCardUseCase>(ActivateCardUseCase);
    provisionMemoryCardUseCase = module.get<ProvisionMemoryCardUseCase>(
      ProvisionMemoryCardUseCase,
    );
    getCardByRingItemIdUseCase = module.get<GetCardByRingItemIdUseCase>(
      GetCardByRingItemIdUseCase,
    );
    setupPinUseCase = module.get<SetupPinUseCase>(SetupPinUseCase);
    changePinUseCase = module.get<ChangePinUseCase>(ChangePinUseCase);
    resetPinUseCase = module.get<ResetPinUseCase>(ResetPinUseCase);
  });

  describe('ResetPinUseCase', () => {
    const challengeId = '66666666-6666-4666-8666-666666666666';
    const otp = '654321';
    const resetCard = {
      ...sampleCard,
      status: 'ACTIVE',
      pinHash: 'old_pin_hash',
    };
    const resetRequest = {
      actor: sampleActor,
      cardId: sampleCard.id,
      newPin: '987654',
      challengeId,
      otp,
    };

    it('resets exactly the PIN bound to the owner and OTP challenge', async () => {
      mockCardRepository.findById.mockResolvedValue(resetCard);
      mockResetOtp.consume.mockResolvedValue(undefined);
      mockCardRepository.resetVerifiedPin.mockResolvedValue(resetCard);

      await expect(
        resetPinUseCase.execute(resetRequest),
      ).resolves.toMatchObject({ success: true });

      expect(mockResetOtp.consume).toHaveBeenCalledWith(
        expect.objectContaining({ challengeId, otp }),
      );
      expect(mockCardRepository.resetVerifiedPin).toHaveBeenCalledWith(
        sampleCard.id,
        'old_pin_hash',
        'hash_987654',
      );
    });

    it('leaves the PIN untouched when the verified challenge cannot be consumed', async () => {
      mockCardRepository.findById.mockResolvedValue(resetCard);
      mockResetOtp.consume.mockRejectedValueOnce(new ForbiddenException());
      await expect(resetPinUseCase.execute(resetRequest)).rejects.toThrow(
        ForbiddenException,
      );
      expect(mockCardRepository.resetVerifiedPin).not.toHaveBeenCalled();
    });

    it('does not let a different customer reset the PIN', async () => {
      mockCardRepository.findById.mockResolvedValue(sampleCard);

      await expect(
        resetPinUseCase.execute({
          actor: {
            ...sampleActor,
            customerIdentityId: '55555555-5555-4555-8555-555555555555',
          },
          cardId: sampleCard.id,
          newPin: '987654',
          challengeId,
          otp,
        }),
      ).rejects.toThrow(ForbiddenException);

      expect(mockResetOtp.consume).not.toHaveBeenCalled();
      expect(mockCardRepository.resetVerifiedPin).not.toHaveBeenCalled();
    });
  });

  describe('ListMyCardsUseCase', () => {
    it('should return paginated cards for customer', async () => {
      mockCardRepository.listCardsByOwner.mockResolvedValue({
        items: [sampleCard],
        total: 1,
      });

      const res = await listMyCardsUseCase.execute({
        actor: sampleActor,
        page: 1,
        limit: 10,
      });

      expect(res.total).toBe(1);
      expect(res.items.length).toBe(1);
      expect(res.items[0].id).toBe(sampleCard.id);
      expect(res.items[0].template).toBeUndefined();
      expect(mockCardRepository.listCardsByOwner).toHaveBeenCalledWith(
        sampleActor.customerIdentityId,
        0,
        10,
      );
    });

    it('returns the template of each card that has one', async () => {
      const withTemplate = {
        ...sampleCard,
        id: '55555555-5555-4555-8555-555555555555',
        templateId: cardTemplate.id,
      };
      mockCardRepository.listCardsByOwner.mockResolvedValue({
        items: [withTemplate, sampleCard],
        total: 2,
      });
      // The reader keys the template view by card id: the pinned version is per card (MK-04).
      mockTemplateReader.forCards.mockResolvedValue(
        new Map([[withTemplate.id, cardTemplate]]),
      );

      const res = await listMyCardsUseCase.execute({ actor: sampleActor });

      expect(mockTemplateReader.forCards).toHaveBeenCalledWith([
        withTemplate,
        sampleCard,
      ]);
      expect(res.items[0].template).toEqual(cardTemplate);
      expect(res.items[1].template).toBeUndefined();
    });
  });

  describe('GetCardDetailUseCase', () => {
    it.each([
      ['RETRYING', 'ACTIVATING'],
      ['FAILED', 'FAILED'],
      [undefined, undefined],
    ])(
      'uses the worker outcome %s for a pending card',
      async (memoryActivationOutcome, expectedState) => {
        mockCardRepository.findById.mockResolvedValue(sampleCard);
        mockEligibility.getHandoverCompletion.mockResolvedValue({
          completed: true,
          memoryActivationOutcome,
        });
        const result = await getCardDetailUseCase.execute({
          actor: sampleActor,
          cardId: sampleCard.id,
        });
        expect(result.activationState).toBe(expectedState);
      },
    );
    it('should return card detail when owner requests', async () => {
      mockCardRepository.findById.mockResolvedValue(sampleCard);

      const res = await getCardDetailUseCase.execute({
        actor: sampleActor,
        cardId: sampleCard.id,
      });

      expect(res.id).toBe(sampleCard.id);
      expect(res.isOwner).toBe(true);
    });

    it('returns the card template, whatever its catalog status', async () => {
      mockCardRepository.findById.mockResolvedValue({
        ...sampleCard,
        templateId: cardTemplate.id,
      });
      mockTemplateReader.forCard.mockResolvedValue(cardTemplate);

      const res = await getCardDetailUseCase.execute({
        actor: sampleActor,
        cardId: sampleCard.id,
      });

      expect(mockTemplateReader.forCard).toHaveBeenCalledWith(
        expect.objectContaining({ templateId: cardTemplate.id }),
      );
      expect(res.template).toEqual(cardTemplate);
    });

    it('should throw NotFoundException if card does not exist', async () => {
      mockCardRepository.findById.mockResolvedValue(undefined);

      await expect(
        getCardDetailUseCase.execute({
          actor: sampleActor,
          cardId: 'missing-id',
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('ActivateCardUseCase', () => {
    it('activates an eligible pending card exactly once after the matching proof', async () => {
      const request = {
        orderId: '55555555-5555-4555-8555-555555555555',
        ringItemId: sampleCard.ringItemId,
        handoverId: '66666666-6666-4666-8666-666666666666',
      };
      const active = { ...sampleCard, status: 'ACTIVE' };
      mockEligibility.getHandoverOwner.mockResolvedValue(
        sampleCard.ownerCustomerIdentityId,
      );
      mockCardRepository.findByRingItemId
        .mockResolvedValueOnce(sampleCard)
        .mockResolvedValueOnce(active);
      mockCardRepository.activateCard.mockResolvedValue(active);

      await expect(activateCardUseCase.afterHandover(request)).resolves.toEqual(
        { activated: true },
      );
      await expect(activateCardUseCase.afterHandover(request)).resolves.toEqual(
        { activated: true },
      );
      expect(mockCardRepository.activateCard).toHaveBeenCalledTimes(1);
    });

    it('should activate card and hash initial pin when provided', async () => {
      mockCardRepository.findById.mockResolvedValue(sampleCard);
      mockCardRepository.activateCard.mockResolvedValue({
        ...sampleCard,
        status: 'ACTIVE',
        activatedAt: new Date(),
        pinHash: 'hash_1234',
      });

      const res = await activateCardUseCase.execute({
        actor: sampleActor,
        cardId: sampleCard.id,
        initialPin: '1234',
      });

      expect(res.status).toBe('ACTIVE');
      expect(res.hasPin).toBe(true);
      expect(mockEligibility.isEligible).toHaveBeenCalledWith(
        sampleCard.ringItemId,
        sampleActor,
      );
      expect(mockPinHasher.hash).toHaveBeenCalledWith('1234');
      expect(mockCardRepository.activateCard).toHaveBeenCalledWith(
        sampleCard.id,
        'hash_1234',
      );
    });
  });

  describe('activation requirements', () => {
    it('rejects a different owner before contacting another service', async () => {
      mockCardRepository.findById.mockResolvedValue({
        ...sampleCard,
        ownerCustomerIdentityId: 'other-customer',
      });
      await expect(
        activateCardUseCase.execute({
          actor: sampleActor,
          cardId: sampleCard.id,
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(mockEligibility.isEligible).not.toHaveBeenCalled();
    });

    it('leaves the card pending when handover or order checks fail', async () => {
      mockCardRepository.findById.mockResolvedValue(sampleCard);
      mockEligibility.isEligible.mockResolvedValue(false);
      await expect(
        activateCardUseCase.execute({
          actor: sampleActor,
          cardId: sampleCard.id,
          initialPin: '1234',
        }),
      ).rejects.toThrow(ConflictException);
      expect(mockCardRepository.activateCard).not.toHaveBeenCalled();
      expect(mockPinHasher.hash).not.toHaveBeenCalled();
    });

    it('leaves the card pending when a dependency is unavailable', async () => {
      mockCardRepository.findById.mockResolvedValue(sampleCard);
      mockEligibility.isEligible.mockRejectedValue(
        new ServiceUnavailableException(),
      );
      await expect(
        activateCardUseCase.execute({
          actor: sampleActor,
          cardId: sampleCard.id,
        }),
      ).rejects.toThrow(ServiceUnavailableException);
      expect(mockCardRepository.activateCard).not.toHaveBeenCalled();
    });

    it('rejects activation when another request has already changed the card', async () => {
      mockCardRepository.findById.mockResolvedValue(sampleCard);
      mockCardRepository.activateCard.mockResolvedValue(undefined);
      await expect(
        activateCardUseCase.execute({
          actor: sampleActor,
          cardId: sampleCard.id,
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('SetupPinUseCase', () => {
    it('requires the owner card to be active before setting a PIN', async () => {
      mockCardRepository.findById.mockResolvedValue(sampleCard);

      await expect(
        setupPinUseCase.execute({
          actor: sampleActor,
          cardId: sampleCard.id,
          pin: '9999',
        }),
      ).rejects.toThrow(ConflictException);
      expect(mockCardRepository.setupPin).not.toHaveBeenCalled();
    });

    it('should set pin when card has no pin yet', async () => {
      mockCardRepository.findById.mockResolvedValue({
        ...sampleCard,
        status: 'ACTIVE',
      });
      mockCardRepository.setupPin.mockResolvedValue({
        ...sampleCard,
        pinHash: 'hash_9999',
        pinUpdatedAt: new Date(),
      });

      const res = await setupPinUseCase.execute({
        actor: sampleActor,
        cardId: sampleCard.id,
        pin: '9999',
      });

      expect(res.success).toBe(true);
      expect(mockCardRepository.setupPin).toHaveBeenCalledWith(
        sampleCard.id,
        'hash_9999',
      );
    });

    it('should throw BadRequestException if pin is already configured', async () => {
      mockCardRepository.findById.mockResolvedValue({
        ...sampleCard,
        pinHash: 'existing_hash',
      });

      await expect(
        setupPinUseCase.execute({
          actor: sampleActor,
          cardId: sampleCard.id,
          pin: '9999',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('ChangePinUseCase', () => {
    it('should update pin if current pin matches', async () => {
      mockCardRepository.findById.mockResolvedValue({
        ...sampleCard,
        status: 'ACTIVE',
        pinHash: 'hash_1234',
      });
      mockCardRepository.applyPinVerification.mockResolvedValue({
        kind: 'verified',
      });
      mockCardRepository.changeVerifiedPin.mockResolvedValue({
        ...sampleCard,
        pinHash: 'hash_5678',
        pinUpdatedAt: new Date(),
      });

      const res = await changePinUseCase.execute({
        actor: sampleActor,
        cardId: sampleCard.id,
        currentPin: '1234',
        newPin: '5678',
      });

      expect(res.success).toBe(true);
      expect(mockCardRepository.changeVerifiedPin).toHaveBeenCalledWith(
        sampleCard.id,
        'hash_1234',
        'hash_5678',
      );
    });

    it('should increment failed attempts when current pin is wrong', async () => {
      mockCardRepository.findById.mockResolvedValue({
        ...sampleCard,
        status: 'ACTIVE',
        pinHash: 'hash_1234',
        pinFailedAttempts: 0,
      });
      mockCardRepository.applyPinVerification.mockResolvedValue({
        kind: 'invalid',
        failedAttempts: 4,
      });

      await expect(
        changePinUseCase.execute({
          actor: sampleActor,
          cardId: sampleCard.id,
          currentPin: '0000',
          newPin: '5678',
        }),
      ).rejects.toThrow('Bạn còn 1 lần thử');

      expect(mockCardRepository.applyPinVerification).toHaveBeenCalledWith({
        cardId: sampleCard.id,
        expectedPinHash: 'hash_1234',
        matches: false,
        maxFailedAttempts: 5,
        lockDurationMs: 15 * 60 * 1000,
      });
      expect(mockCardRepository.changeVerifiedPin).not.toHaveBeenCalled();
    });

    it('should reject changing the PIN after another request has changed it', async () => {
      mockCardRepository.findById.mockResolvedValue({
        ...sampleCard,
        status: 'ACTIVE',
        pinHash: 'hash_1234',
      });
      mockCardRepository.applyPinVerification.mockResolvedValue({
        kind: 'verified',
      });
      mockCardRepository.changeVerifiedPin.mockResolvedValue(undefined);

      await expect(
        changePinUseCase.execute({
          actor: sampleActor,
          cardId: sampleCard.id,
          currentPin: '1234',
          newPin: '5678',
        }),
      ).rejects.toThrow('Trạng thái mã PIN đã thay đổi');
    });
  });

  describe('ProvisionMemoryCardUseCase', () => {
    const request = {
      actor: sampleActor,
      orderId: '55555555-5555-4555-8555-555555555555',
      ringItemId: sampleCard.ringItemId,
      ownerCustomerIdentityId: sampleCard.ownerCustomerIdentityId,
      ownerEmail: sampleCard.ownerEmail,
    };

    it.each(['FINGERPRINT', 'SOUNDWAVE'])(
      'provisions an eligible %s ring',
      async (personalizationPackage) => {
        mockProvisioningRings.find.mockResolvedValue({
          personalizationPackage,
          memoryEnabled: true,
        });
        mockCardRepository.provisionCard.mockResolvedValue(sampleCard);

        const res = await provisionMemoryCardUseCase.execute(request);

        expect(mockProvisioningRings.find).toHaveBeenCalledWith({
          actor: request.actor,
          orderId: request.orderId,
          ringItemId: request.ringItemId,
        });

        expect(res.id).toBe(sampleCard.id);
        expect(res.ringItemId).toBe(sampleCard.ringItemId);
        expect(mockCardRepository.provisionCard).toHaveBeenCalledWith({
          ringItemId: sampleCard.ringItemId,
          ownerCustomerIdentityId: sampleCard.ownerCustomerIdentityId,
          ownerEmail: sampleCard.ownerEmail,
        });
      },
    );

    it.each([
      { personalizationPackage: 'NONE', memoryEnabled: true },
      { personalizationPackage: 'FINGERPRINT', memoryEnabled: false },
    ])('rejects ineligible rings before saving a card (%o)', async (item) => {
      mockProvisioningRings.find.mockResolvedValue(item);
      await expect(provisionMemoryCardUseCase.execute(request)).rejects.toThrow(
        BadRequestException,
      );
      expect(mockCardRepository.provisionCard).not.toHaveBeenCalled();
    });

    it('rejects a caller supplying another customer identity', async () => {
      await expect(
        provisionMemoryCardUseCase.execute({
          ...request,
          ownerCustomerIdentityId: '66666666-6666-4666-8666-666666666666',
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(mockProvisioningRings.find).not.toHaveBeenCalled();
      expect(mockCardRepository.provisionCard).not.toHaveBeenCalled();
    });

    it('rejects a ring outside the verified owner order', async () => {
      mockProvisioningRings.find.mockResolvedValue(undefined);
      await expect(provisionMemoryCardUseCase.execute(request)).rejects.toThrow(
        NotFoundException,
      );
      expect(mockCardRepository.provisionCard).not.toHaveBeenCalled();
    });

    it('does not create a card when Commerce verification is unavailable', async () => {
      mockProvisioningRings.find.mockRejectedValue(
        new ServiceUnavailableException(),
      );
      await expect(provisionMemoryCardUseCase.execute(request)).rejects.toThrow(
        ServiceUnavailableException,
      );
      expect(mockCardRepository.provisionCard).not.toHaveBeenCalled();
    });
  });

  describe('GetCardByRingItemIdUseCase', () => {
    it('should find card by ring item id', async () => {
      mockCardRepository.findByRingItemId.mockResolvedValue(sampleCard);

      const res = await getCardByRingItemIdUseCase.execute({
        actor: sampleActor,
        ringItemId: sampleCard.ringItemId,
      });

      expect(res.id).toBe(sampleCard.id);
      expect(res.isOwner).toBe(true);
      expect(mockCardRepository.findByRingItemId).toHaveBeenCalledWith(
        sampleCard.ringItemId,
      );
    });

    it('should throw NotFoundException when card does not exist', async () => {
      mockCardRepository.findByRingItemId.mockResolvedValue(undefined);

      await expect(
        getCardByRingItemIdUseCase.execute({
          actor: sampleActor,
          ringItemId: 'non-existent-ring-item',
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
