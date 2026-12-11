import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { CreateOrderUseCase } from './create-order.use-case';
import { OPERATIONS_PRIVACY_NOTICE } from './operations-privacy-notice.port';
import { ORDERING_REPOSITORY } from './ordering.repository';

describe('CreateOrderUseCase', () => {
  let useCase: CreateOrderUseCase;

  const mockRepository = {
    findDraftsByIds: jest.fn(),
    createOrderTransaction: jest.fn(),
    findOrderById: jest.fn(),
    findOrderPayments: jest.fn(),
  };
  const mockPrivacyNotice = { getCurrentVersion: jest.fn() };

  const validUserId = '11111111-1111-4111-8111-111111111111';
  const validCustomerIdentityId = '33333333-3333-4333-8333-333333333333';
  const validGuestId = '22222222-2222-4222-8222-222222222222';
  const verifiedGuest = {
    actor: { customerIdentityId: validCustomerIdentityId },
    checkoutGuestSessionId: validGuestId,
  };

  const basePayload = {
    actor: {
      userId: validUserId,
      customerIdentityId: validCustomerIdentityId,
    },
    selectedDraftIds: ['draft-1'],
    fulfillmentMode: 'DELIVERY',
    recipientName: 'Nguyen Van A',
    recipientPhone: '0901234567',
    recipientEmail: 'a@example.com',
    deliveryAddressJson: JSON.stringify({ city: 'HCM' }),
    expectedTotal: 10000000,
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CreateOrderUseCase,
        { provide: ORDERING_REPOSITORY, useValue: mockRepository },
        { provide: OPERATIONS_PRIVACY_NOTICE, useValue: mockPrivacyNotice },
      ],
    }).compile();

    useCase = module.get<CreateOrderUseCase>(CreateOrderUseCase);
    jest.clearAllMocks();
    mockPrivacyNotice.getCurrentVersion.mockResolvedValue('v1');
  });

  it.each([false, true])(
    'requires expectedTotal for every order (confirmFinalQuote %s)',
    async (confirmFinalQuote) => {
      const { expectedTotal: _omitted, ...withoutTotal } = basePayload;
      void _omitted;
      await expect(
        useCase.execute({ ...withoutTotal, confirmFinalQuote }),
      ).rejects.toThrow(new BadRequestException('expectedTotal is required'));
      await expect(
        useCase.execute({ ...basePayload, expectedTotal: Number.NaN }),
      ).rejects.toThrow(BadRequestException);
      expect(mockRepository.findDraftsByIds).not.toHaveBeenCalled();
      expect(mockRepository.createOrderTransaction).not.toHaveBeenCalled();
    },
  );

  it('should throw BadRequestException if actor is missing', async () => {
    await expect(
      useCase.execute({
        ...basePayload,
        actor: {},
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('should throw BadRequestException if draft count is not 1 or 2', async () => {
    await expect(
      useCase.execute({
        ...basePayload,
        selectedDraftIds: [],
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      useCase.execute({
        ...basePayload,
        selectedDraftIds: ['d1', 'd2', 'd3'],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('should throw NotFoundException if drafts are not found', async () => {
    mockRepository.findDraftsByIds.mockResolvedValue([]);

    await expect(useCase.execute(basePayload)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('should throw BadRequestException if USER actor is missing customerIdentityId', async () => {
    await expect(
      useCase.execute({
        ...basePayload,
        actor: { userId: validUserId },
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('should throw ForbiddenException if selected draft belongs to another user', async () => {
    mockRepository.findDraftsByIds.mockResolvedValue([
      {
        id: 'draft-1',
        ownerUserId: '99999999-9999-4999-8999-999999999999',
        personalizationPackage: 'NONE',
      },
    ]);

    await expect(useCase.execute(basePayload)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('should throw ForbiddenException if guest checks out personalized ring', async () => {
    mockRepository.findDraftsByIds.mockResolvedValue([
      {
        id: 'draft-1',
        cartId: 'cart-1',
        cartGuestSessionId: validGuestId,
        guestSessionId: validGuestId,
        personalizationPackage: 'FINGERPRINT',
      },
    ]);

    await expect(
      useCase.execute({
        ...basePayload,
        ...verifiedGuest,
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('requires verified guest identity before reading checkout drafts', async () => {
    await expect(
      useCase.execute({
        ...basePayload,
        actor: { guestSessionId: validGuestId },
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(mockRepository.findDraftsByIds).not.toHaveBeenCalled();
  });

  it('rejects a verified guest token without a bound cart before reading drafts', async () => {
    await expect(
      useCase.execute({ ...basePayload, actor: verifiedGuest.actor }),
    ).rejects.toThrow(ForbiddenException);
    expect(mockRepository.findDraftsByIds).not.toHaveBeenCalled();
  });

  it('rejects checkout of a draft from a different guest cart', async () => {
    mockRepository.findDraftsByIds.mockResolvedValue([
      {
        id: 'draft-1',
        cartGuestSessionId: '55555555-5555-4555-8555-555555555555',
        personalizationPackage: 'NONE',
      },
    ]);

    await expect(
      useCase.execute({ ...basePayload, ...verifiedGuest }),
    ).rejects.toThrow(ForbiddenException);
    expect(mockRepository.createOrderTransaction).not.toHaveBeenCalled();
  });

  it('rejects an existing draft with Memory enabled for NONE before saving', async () => {
    mockRepository.findDraftsByIds.mockResolvedValue([
      {
        id: 'draft-1',
        cartId: 'cart-1',
        cartOwnerUserId: validUserId,
        personalizationPackage: 'NONE',
        memoryEnabled: true,
      },
    ]);

    await expect(useCase.execute(basePayload)).rejects.toThrow(
      BadRequestException,
    );
    expect(mockRepository.createOrderTransaction).not.toHaveBeenCalled();
  });

  it('should throw BadRequestException if personalized ring has no preP1Acknowledgement', async () => {
    mockRepository.findDraftsByIds.mockResolvedValue([
      {
        id: 'draft-1',
        cartId: 'cart-1',
        ownerUserId: validUserId,
        personalizationPackage: 'SOUNDWAVE',
      },
    ]);

    await expect(useCase.execute(basePayload)).rejects.toThrow(
      BadRequestException,
    );
  });

  describe('current Pre-P1 notice checks', () => {
    const checkout = (noticeVersion: string) => ({
      ...basePayload,
      preP1Acknowledgement: {
        noticeVersion,
        privacyNoticeAcknowledged: true,
        p1NonrefundAcknowledged: true,
      },
    });

    beforeEach(() => {
      mockRepository.findDraftsByIds.mockResolvedValue([
        {
          id: 'draft-1',
          cartId: 'cart-1',
          ownerUserId: validUserId,
          personalizationPackage: 'SOUNDWAVE',
        },
      ]);
    });

    it('returns a conflict if the submitted version is stale', async () => {
      await expect(useCase.execute(checkout('v1.0'))).rejects.toThrow(
        ConflictException,
      );
      expect(mockRepository.createOrderTransaction).not.toHaveBeenCalled();
    });

    it('requires a notice version before checking Operations', async () => {
      await expect(useCase.execute(checkout(' '))).rejects.toThrow(
        BadRequestException,
      );
      expect(mockPrivacyNotice.getCurrentVersion).not.toHaveBeenCalled();
      expect(mockRepository.createOrderTransaction).not.toHaveBeenCalled();
    });

    it('keeps the drafts in the cart when Operations is unavailable', async () => {
      mockPrivacyNotice.getCurrentVersion.mockRejectedValue(
        new ServiceUnavailableException(),
      );
      await expect(useCase.execute(checkout('v1'))).rejects.toThrow(
        ServiceUnavailableException,
      );
      expect(mockRepository.createOrderTransaction).not.toHaveBeenCalled();
    });
  });

  it('rejects drafts spread across two carts owned by the same user', async () => {
    mockRepository.findDraftsByIds.mockResolvedValue([
      {
        id: 'draft-1',
        cartId: 'cart-1',
        cartOwnerUserId: validUserId,
        personalizationPackage: 'NONE',
      },
      {
        id: 'draft-2',
        cartId: 'cart-2',
        cartOwnerUserId: validUserId,
        personalizationPackage: 'NONE',
      },
    ]);
    await expect(
      useCase.execute({
        ...basePayload,
        selectedDraftIds: ['draft-1', 'draft-2'],
      }),
    ).rejects.toThrow('Select all drafts from the same active cart');
    expect(mockRepository.createOrderTransaction).not.toHaveBeenCalled();
  });

  it('should create order successfully for personalized ring with AWAITING_P1 and 30% deposit using customerIdentityId', async () => {
    mockRepository.findDraftsByIds.mockResolvedValue([
      {
        id: 'draft-1',
        cartId: 'cart-1',
        ownerUserId: validUserId,
        templateVariantId: 'var-1',
        templateCode: 'T1',
        templateName: 'Ring 1',
        materialName: 'Gold',
        targetSize: 12,
        personalizationPackage: 'FINGERPRINT',
        memoryEnabled: true,
        gemstoneConfigJson: [],
        estimatedPrice: 10000000,
        updatedAt: new Date(),
      },
    ]);
    mockRepository.createOrderTransaction.mockResolvedValue({
      orderId: 'order-1',
      orderNo: 'ORD-001',
      status: 'AWAITING_P1',
      sourcePlanMode: 'N/A',
      createdAt: new Date('2026-11-25T10:00:00Z'),
      itemsCount: 1,
      totalAmount: 10000000,
      items: [],
    });

    const res = await useCase.execute({
      ...basePayload,
      preP1Acknowledgement: {
        privacyNoticeAcknowledged: true,
        p1NonrefundAcknowledged: true,
        noticeVersion: 'v1',
      },
    });

    expect(mockRepository.createOrderTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        ownerCustomerIdentityId: validCustomerIdentityId,
        preP1NoticeVersion: 'v1',
        expectedTotal: 10000000,
      }),
    );
    const [[transactionInput]] = mockRepository.createOrderTransaction.mock
      .calls as [[Record<string, unknown>]];
    expect(transactionInput).not.toHaveProperty('autoFinalQuote');
    expect(res.orderId).toBe('order-1');
    expect(res.status).toBe('AWAITING_P1');
    expect(res.depositAmount).toBe(3000000);
  });

  it.each(['account', 'verified guest'] as const)(
    'creates an all-NONE order with no deposit for a %s',
    async (owner) => {
      const ownership =
        owner === 'account'
          ? { cartOwnerUserId: validUserId }
          : { cartGuestSessionId: validGuestId, guestSessionId: validGuestId };
      mockRepository.findDraftsByIds.mockResolvedValue([
        {
          id: 'draft-1',
          cartId: 'cart-1',
          ...ownership,
          templateVariantId: 'var-1',
          templateCode: 'T1',
          templateName: 'Ring 1',
          materialName: 'Gold',
          targetSize: 12,
          personalizationPackage: 'NONE',
          memoryEnabled: false,
          gemstoneConfigJson: [],
          estimatedPrice: 5000000,
          updatedAt: new Date(),
        },
      ]);
      mockRepository.createOrderTransaction.mockResolvedValue({
        orderId: 'order-2',
        orderNo: 'ORD-002',
        status: 'PENDING_FINAL_QUOTE',
        sourcePlanMode: 'N/A',
        createdAt: new Date('2026-11-25T10:00:00Z'),
        itemsCount: 1,
        totalAmount: 5000000,
        items: [],
      });

      const res = await useCase.execute({
        ...basePayload,
        ...(owner === 'verified guest' ? verifiedGuest : {}),
      });

      expect(res.orderId).toBe('order-2');
      expect(res.status).toBe('PENDING_FINAL_QUOTE');
      expect(res.depositAmount).toBe(0);
    },
  );

  it.each(['account', 'verified guest'] as const)(
    'confirms an all-NONE checkout into AWAITING_P1 with a 30% P1 and no Production Lock for a %s',
    async (owner) => {
      const ownership =
        owner === 'account'
          ? { cartOwnerUserId: validUserId }
          : { cartGuestSessionId: validGuestId, guestSessionId: validGuestId };
      mockRepository.findDraftsByIds.mockResolvedValue([
        {
          id: 'draft-1',
          cartId: 'cart-1',
          ...ownership,
          templateVariantId: 'var-1',
          templateCode: 'T1',
          templateName: 'Ring 1',
          materialName: 'Gold',
          targetSize: 12,
          personalizationPackage: 'NONE',
          memoryEnabled: false,
          gemstoneConfigJson: [],
          estimatedPrice: 5000000,
          updatedAt: new Date(),
        },
      ]);
      mockRepository.createOrderTransaction.mockResolvedValue({
        orderId: 'order-3',
        orderNo: 'ORD-003',
        status: 'AWAITING_P1',
        sourcePlanMode: 'N/A',
        createdAt: new Date('2026-12-08T10:00:00Z'),
        itemsCount: 1,
        totalAmount: 5000000,
        items: [],
        finalQuote: {
          status: 'CONFIRMED',
          quoteId: 'quote-1',
          confirmationId: 'confirmation-1',
          nextOrderStatus: 'AWAITING_P1',
          totalAmount: 5000000,
        },
      });
      // Relative to the real clock: the P1 window (24 hours) must still be open when the test runs.
      const acceptedAt = new Date(Date.now() - 60 * 60 * 1000);
      mockRepository.findOrderById.mockResolvedValue({
        id: 'order-3',
        status: 'AWAITING_P1',
        createdAt: acceptedAt,
        currentQuote: {
          id: 'quote-1',
          quoteType: 'FINAL',
          status: 'ACCEPTED',
          currency: 'VND',
          totalAmount: 5000000,
          deliveryAmount: 0,
          acceptedAt,
        },
        ringItems: [{ personalizationPackage: 'NONE' }],
      });
      mockRepository.findOrderPayments.mockResolvedValue([]);

      const res = await useCase.execute({
        ...basePayload,
        ...(owner === 'verified guest' ? verifiedGuest : {}),
        confirmFinalQuote: true,
        expectedTotal: 5000000,
      });

      expect(res.status).toBe('AWAITING_P1');
      expect(res.depositAmount).toBe(1500000);
      expect(res.finalQuoteStatus).toBe('CONFIRMED');
      expect(res.nextPayment).toMatchObject({
        stage: 'DEPOSIT_P1',
        amountDue: 1500000,
        canPay: true,
        expiresAt: new Date(
          acceptedAt.getTime() + 24 * 60 * 60 * 1000,
        ).toISOString(),
      });
    },
  );
});
