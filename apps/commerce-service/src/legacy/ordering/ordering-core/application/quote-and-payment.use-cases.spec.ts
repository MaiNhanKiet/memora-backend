import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  acceptFinalQuoteByPaymentInTransaction,
  PrismaOrderingQuotesDelegate,
} from '../infrastructure/prisma-ordering-quotes.delegate';
import { ClaimQuoteAction } from '@app/contracts';
import { AcceptServiceQuoteUseCase } from './claim-quote.use-cases';
import { CloseSupersededOrderPaymentsUseCase } from './close-superseded-order-payments.use-case';
import { ConfirmFinalQuoteUseCase } from './final-quote.use-cases';
import { ProductionAuthorizationUseCases } from './production-authorization.use-cases';
import { ORDERING_REPOSITORY } from './ordering.repository';
import { OPERATIONS_CLAIM_ACCESS } from './operations-claim-access.port';
import {
  CreateRefundRequestUseCase,
  GetOrderInvoiceUseCase,
  GetPaymentReceiptUseCase,
} from './payment-query-and-refund.use-cases';
import {
  CreateClaimPaymentLinkUseCase,
  CreateOrderPaymentLinkUseCase,
  ProcessPayosWebhookUseCase,
} from './payos-payment.use-cases';
import { PAYOS_GATEWAY } from './payos.gateway';
import { SALES_DOCUMENTS_REPOSITORY } from './sales-documents.repository';
import { SalesDocumentsUseCases } from './sales-documents.use-cases';

describe('Quote & Payment UseCases', () => {
  let confirmFinalQuoteUseCase: ConfirmFinalQuoteUseCase;
  let acceptServiceQuoteUseCase: AcceptServiceQuoteUseCase;
  let createOrderPaymentLinkUseCase: CreateOrderPaymentLinkUseCase;
  let processPayosWebhookUseCase: ProcessPayosWebhookUseCase;
  let getOrderInvoiceUseCase: GetOrderInvoiceUseCase;
  let getPaymentReceiptUseCase: GetPaymentReceiptUseCase;
  let createRefundRequestUseCase: CreateRefundRequestUseCase;
  let createClaimPaymentLinkUseCase: CreateClaimPaymentLinkUseCase;
  let closeSupersededOrderPayments: CloseSupersededOrderPaymentsUseCase;

  const mockRepository = {
    findOrderById: jest.fn(),
    findAdminOrderById: jest.fn(),
    listOrderQuotes: jest.fn(),
    createFinalQuote: jest.fn(),
    findQuoteById: jest.fn(),
    updateFinalQuote: jest.fn(),
    publishFinalQuote: jest.fn(),
    confirmFinalQuote: jest.fn(),
    rejectFinalQuote: jest.fn(),
    findFinalConfirmations: jest.fn(),
    findOrderPayments: jest.fn(),
    findOrderPaymentById: jest.fn(),
    findPaymentTransactionById: jest.fn(),
    createRefundRequest: jest.fn(),
    findClaimQuotes: jest.fn(),
    findClaimQuoteById: jest.fn(),
    acceptClaimQuote: jest.fn(),
    beginClaimPaymentAttempt: jest.fn(),
    closeClaimPaymentAttempt: jest.fn(),
    beginOrderPaymentAttempt: jest.fn(),
    findSupersededOrderPaymentAttempts: jest.fn(),
    closeSupersededOrderPaymentAttempt: jest.fn(),
    saveOrderPaymentLink: jest.fn(),
    findTransactionByOrderCode: jest.fn(),
    markPaymentTransactionSucceeded: jest.fn(),
  };

  const getPaymentInformation = jest.fn();
  const mockPayosGateway = {
    generateOrderCode: jest.fn().mockReturnValue(123456),
    createPaymentLink: jest.fn(),
    cancelPaymentLink: jest.fn(),
    verifyWebhookSignature: jest.fn(),
    getPaymentInformation,
    // Existing cases model "a link exists" or "state unknown" through getPaymentInformation.
    lookupPaymentLink: jest.fn(async (orderCode: number) => {
      const info = (await getPaymentInformation(orderCode)) as unknown;
      return info ? { outcome: 'FOUND', info } : { outcome: 'UNAVAILABLE' };
    }),
  };
  const mockClaimAccess = {
    authorize: jest.fn(),
    getReturnReceipt: jest.fn(),
    getExecutionContext: jest.fn(),
  };
  const mockDocuments = { findReceipt: jest.fn(), findInvoice: jest.fn() };
  const mockPdf = { download: jest.fn() };

  const validUserId = '11111111-1111-4111-8111-111111111111';
  const validCustomerIdentityId = '33333333-3333-4333-8333-333333333333';
  const claimId = '44444444-4444-4444-8444-444444444444';
  const claimQuoteId = '55555555-5555-4555-8555-555555555555';
  const salesOrderId = '62222222-2222-4222-8222-222222222222';
  const receiptPaymentId = '72222222-2222-4222-8222-222222222222';
  const actor = {
    userId: validUserId,
    customerIdentityId: validCustomerIdentityId,
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ConfirmFinalQuoteUseCase,
        {
          provide: ProductionAuthorizationUseCases,
          useValue: {
            afterConfirmation: jest.fn(
              (
                _orderId: string,
                _confirmationId: string,
                currentStatus: string,
              ) => Promise.resolve(currentStatus),
            ),
          },
        },
        AcceptServiceQuoteUseCase,
        CloseSupersededOrderPaymentsUseCase,
        CreateOrderPaymentLinkUseCase,
        ProcessPayosWebhookUseCase,
        GetOrderInvoiceUseCase,
        GetPaymentReceiptUseCase,
        { provide: SALES_DOCUMENTS_REPOSITORY, useValue: mockDocuments },
        { provide: SalesDocumentsUseCases, useValue: mockPdf },
        CreateRefundRequestUseCase,
        CreateClaimPaymentLinkUseCase,
        { provide: ORDERING_REPOSITORY, useValue: mockRepository },
        { provide: PAYOS_GATEWAY, useValue: mockPayosGateway },
        { provide: OPERATIONS_CLAIM_ACCESS, useValue: mockClaimAccess },
      ],
    }).compile();

    confirmFinalQuoteUseCase = module.get<ConfirmFinalQuoteUseCase>(
      ConfirmFinalQuoteUseCase,
    );
    acceptServiceQuoteUseCase = module.get<AcceptServiceQuoteUseCase>(
      AcceptServiceQuoteUseCase,
    );
    createOrderPaymentLinkUseCase = module.get<CreateOrderPaymentLinkUseCase>(
      CreateOrderPaymentLinkUseCase,
    );
    closeSupersededOrderPayments = module.get(
      CloseSupersededOrderPaymentsUseCase,
    );
    processPayosWebhookUseCase = module.get<ProcessPayosWebhookUseCase>(
      ProcessPayosWebhookUseCase,
    );
    getOrderInvoiceUseCase = module.get<GetOrderInvoiceUseCase>(
      GetOrderInvoiceUseCase,
    );
    getPaymentReceiptUseCase = module.get(GetPaymentReceiptUseCase);
    createRefundRequestUseCase = module.get<CreateRefundRequestUseCase>(
      CreateRefundRequestUseCase,
    );
    createClaimPaymentLinkUseCase = module.get(CreateClaimPaymentLinkUseCase);
    jest.clearAllMocks();
    mockClaimAccess.authorize.mockResolvedValue(true);
    mockClaimAccess.getExecutionContext.mockResolvedValue({
      claimId,
      status: 'RESOLUTION_IN_PROGRESS',
      processingStatus: 'WAITING_SERVICE_QUOTE',
      decisionCode: 'PAID_MAINTENANCE_APPROVED',
      decisionEventId: '76666666-6666-4666-8666-666666666666',
    });
  });

  describe('Quote UseCases', () => {
    it('should confirm final quote and advance order to AWAITING_P2', async () => {
      mockRepository.findOrderById.mockResolvedValue({
        id: 'order-1',
        currentQuoteId: 'q-1',
        sourcePlanMode: 'SHARED',
        ringItems: [{ personalizationPackage: 'FINGERPRINT' }],
      });
      mockRepository.findQuoteById.mockResolvedValue({
        id: 'q-1',
        status: 'ISSUED',
        validUntil: new Date(Date.now() + 86400000),
      });
      mockRepository.confirmFinalQuote.mockResolvedValue({
        id: 'conf-1',
        nextOrderStatus: 'AWAITING_P2',
        orderId: 'order-1',
        quoteId: 'q-1',
        quoteNo: 'QUO-F1',
        quoteTotalAmount: 10000000,
        confirmedByCustomerIdentityId: validCustomerIdentityId,
        status: 'ACTIVE',
        confirmedAt: new Date('2026-11-25T10:00:00Z'),
        items: [],
      });

      const res = await confirmFinalQuoteUseCase.execute({
        actor: {
          userId: validUserId,
          customerIdentityId: validCustomerIdentityId,
        },
        orderId: 'order-1',
        quoteId: 'q-1',
      });

      expect(mockRepository.confirmFinalQuote).toHaveBeenCalledWith(
        'order-1',
        'q-1',
        validCustomerIdentityId,
      );
      expect(res.nextOrderStatus).toBe('AWAITING_P2');
      expect(res.confirmationId).toBe('conf-1');
    });

    it('requires the client to identify the final quote explicitly', async () => {
      await expect(
        confirmFinalQuoteUseCase.execute({ actor, orderId: 'order-1' }),
      ).rejects.toThrow(BadRequestException);
      expect(mockRepository.confirmFinalQuote).not.toHaveBeenCalled();
    });

    it('rejects confirmation after a different final quote becomes active', async () => {
      mockRepository.findOrderById.mockResolvedValue({
        id: 'order-1',
        currentQuoteId: 'q-2',
      });

      await expect(
        confirmFinalQuoteUseCase.execute({
          actor,
          orderId: 'order-1',
          quoteId: 'q-1',
        }),
      ).rejects.toThrow(ConflictException);
      expect(mockRepository.confirmFinalQuote).not.toHaveBeenCalled();
    });

    it('lets the verified guest who owns an all-NONE order confirm a quote without an expiry', async () => {
      mockRepository.findOrderById.mockResolvedValue({
        id: 'order-1',
        currentQuoteId: 'q-1',
        ringItems: [
          { personalizationPackage: 'NONE' },
          { personalizationPackage: 'NONE' },
        ],
      });
      mockRepository.findQuoteById.mockResolvedValue({
        id: 'q-1',
        status: 'ISSUED',
      });
      mockRepository.confirmFinalQuote.mockResolvedValue({
        id: 'conf-1',
        orderId: 'order-1',
        quoteId: 'q-1',
        nextOrderStatus: 'PRODUCTION_AUTHORIZED',
        status: 'ACTIVE',
        confirmedAt: new Date('2026-11-25T10:00:00Z'),
        items: [],
      });

      await expect(
        confirmFinalQuoteUseCase.execute({
          actor: { customerIdentityId: validCustomerIdentityId },
          orderId: 'order-1',
          quoteId: 'q-1',
        }),
      ).resolves.toMatchObject({ confirmationId: 'conf-1', quoteId: 'q-1' });
      expect(mockRepository.findOrderById).toHaveBeenCalledWith(
        'order-1',
        validCustomerIdentityId,
      );
    });

    it('confirms a final quote after its validUntil (MF02-BR06: no date expiry)', async () => {
      mockRepository.findOrderById.mockResolvedValue({
        id: 'order-1',
        currentQuoteId: 'q-1',
        ringItems: [{ personalizationPackage: 'NONE' }],
      });
      mockRepository.findQuoteById.mockResolvedValue({
        id: 'q-1',
        status: 'ISSUED',
        validUntil: new Date('2000-01-01T00:00:00Z'),
      });
      mockRepository.confirmFinalQuote.mockResolvedValue({
        id: 'conf-1',
        orderId: 'order-1',
        quoteId: 'q-1',
        nextOrderStatus: 'PRODUCTION_AUTHORIZED',
        status: 'ACTIVE',
        confirmedAt: new Date('2026-11-25T10:00:00Z'),
        items: [],
      });

      await expect(
        confirmFinalQuoteUseCase.execute({
          actor,
          orderId: 'order-1',
          quoteId: 'q-1',
        }),
      ).resolves.toMatchObject({ quoteId: 'q-1' });
      expect(mockRepository.confirmFinalQuote).toHaveBeenCalled();
    });

    it('should accept SERVICE quote idempotently or when ISSUED', async () => {
      mockRepository.findClaimQuoteById.mockResolvedValue({
        id: claimQuoteId,
        quoteType: 'SERVICE',
        status: 'ISSUED',
        validUntil: new Date(Date.now() + 86400000),
      });
      mockRepository.acceptClaimQuote.mockResolvedValue({
        id: claimQuoteId,
        status: 'ACCEPTED',
        acceptedAt: new Date('2026-11-25T10:00:00Z'),
      });

      const res = await acceptServiceQuoteUseCase.execute({
        actor: {
          userId: validUserId,
          customerIdentityId: validCustomerIdentityId,
        },
        claimId,
        quoteId: claimQuoteId,
      });

      expect(res.success).toBe(true);
      expect(res.status).toBe('ACCEPTED');
    });

    it('should reject non-ISSUED service quote', async () => {
      mockRepository.findClaimQuoteById.mockResolvedValue({
        id: claimQuoteId,
        quoteType: 'SERVICE',
        status: 'DRAFT',
      });

      await expect(
        acceptServiceQuoteUseCase.execute({
          actor: {
            userId: validUserId,
            customerIdentityId: validCustomerIdentityId,
          },
          claimId,
          quoteId: claimQuoteId,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('does not read the quote when Operations denies the claim', async () => {
      mockClaimAccess.authorize.mockResolvedValue(false);
      await expect(
        acceptServiceQuoteUseCase.execute({
          actor,
          claimId,
          quoteId: claimQuoteId,
        }),
      ).rejects.toThrow(NotFoundException);
      expect(mockClaimAccess.authorize).toHaveBeenCalledWith({
        actor,
        claimId,
        action: ClaimQuoteAction.ACCEPT_QUOTE,
      });
      expect(mockRepository.findClaimQuoteById).not.toHaveBeenCalled();
    });
  });

  describe('Payment UseCases', () => {
    it('should create payment link for DEPOSIT_P1 (30%)', async () => {
      mockRepository.findOrderById.mockResolvedValue({
        id: 'order-1',
        orderNo: 'ORD-001',
        status: 'AWAITING_P1',
        currentQuote: {
          id: 'q-1',
          totalAmount: 15000000,
          currency: 'VND',
        },
      });
      mockPayosGateway.generateOrderCode.mockReturnValue(987654);
      mockPayosGateway.createPaymentLink.mockResolvedValue({
        paymentLinkId: 'pl_987654',
        orderCode: 987654,
        amount: 4500000,
        currency: 'VND',
        checkoutUrl: 'https://pay.payos.vn/web/pl_987654',
        qrCode: 'QR_MOCK',
      });
      const transaction = {
        id: 'tx-1',
        amount: 4500000,
        paymentStage: 'DEPOSIT_P1',
        providerOrderCode: 987654n,
        currency: 'VND',
        status: 'PENDING',
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      };
      mockRepository.beginOrderPaymentAttempt.mockResolvedValue({
        transaction,
        created: true,
      });
      mockRepository.saveOrderPaymentLink.mockResolvedValue({
        transaction,
        supersededQuote: false,
      });

      const res = await createOrderPaymentLinkUseCase.execute({
        actor: {
          userId: validUserId,
          customerIdentityId: validCustomerIdentityId,
        },
        orderId: 'order-1',
        expectedQuoteId: 'q-1',
      });

      expect(res.amount).toBe(4500000);
      expect(mockRepository.beginOrderPaymentAttempt).toHaveBeenCalledWith(
        expect.objectContaining({ orderId: 'order-1', expectedQuoteId: 'q-1' }),
      );
      expect(res.paymentStage).toBe('DEPOSIT_P1');
      expect(res.checkoutUrl).toContain('pl_987654');
    });

    describe('Superseded final quote payments', () => {
      const payment = {
        id: 'old-p2',
        amount: 4000000,
        providerOrderCode: 42n,
        metadataJson: { paymentLinkId: 'old-link' },
      };
      const link = { orderCode: 42, id: 'old-link', amount: 4000000 };

      beforeEach(() => {
        mockRepository.findSupersededOrderPaymentAttempts.mockResolvedValue([
          payment,
        ]);
      });

      it('closes the old attempt only after PayOS confirms cancellation', async () => {
        mockPayosGateway.cancelPaymentLink.mockResolvedValue({
          ...link,
          status: 'CANCELLED',
          amountPaid: 0,
          amountRemaining: 4000000,
        });
        await closeSupersededOrderPayments.execute('order-1');
        expect(mockPayosGateway.cancelPaymentLink).toHaveBeenCalledWith(42);
        expect(
          mockRepository.closeSupersededOrderPaymentAttempt,
        ).toHaveBeenCalledWith('old-p2');
        expect(
          mockRepository.markPaymentTransactionSucceeded,
        ).not.toHaveBeenCalled();
      });

      it('records a payment received before the cancellation completed', async () => {
        mockPayosGateway.cancelPaymentLink.mockResolvedValue(null);
        mockPayosGateway.getPaymentInformation.mockResolvedValue({
          ...link,
          status: 'PAID',
          amountPaid: 4000000,
          amountRemaining: 0,
        });
        await closeSupersededOrderPayments.execute('order-1');
        expect(
          mockRepository.markPaymentTransactionSucceeded,
        ).toHaveBeenCalledWith(
          expect.objectContaining({ transactionId: 'old-p2' }),
        );
        expect(
          mockRepository.closeSupersededOrderPaymentAttempt,
        ).not.toHaveBeenCalled();
      });

      it('leaves an uncertain payment pending for retry', async () => {
        mockPayosGateway.cancelPaymentLink.mockResolvedValue(null);
        mockPayosGateway.getPaymentInformation.mockResolvedValue(null);
        await closeSupersededOrderPayments.execute('order-1');
        expect(
          mockRepository.closeSupersededOrderPaymentAttempt,
        ).not.toHaveBeenCalled();
        expect(
          mockRepository.markPaymentTransactionSucceeded,
        ).not.toHaveBeenCalled();
      });
    });

    it('should throw ForbiddenException if PayOS webhook signature is invalid', async () => {
      mockPayosGateway.verifyWebhookSignature.mockReturnValue(false);

      await expect(
        processPayosWebhookUseCase.execute({
          code: '00',
          desc: 'success',
          success: true,
          dataJson: JSON.stringify({ orderCode: 123 }),
          signature: 'bad-sig',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should mark transaction succeeded on valid PayOS webhook', async () => {
      mockPayosGateway.verifyWebhookSignature.mockReturnValue(true);
      mockRepository.findTransactionByOrderCode.mockResolvedValue({
        id: 'tx-1',
        orderId: 'order-1',
        orderStatus: 'AWAITING_P1',
        paymentStage: 'DEPOSIT_P1',
        status: 'PENDING',
        transactionType: 'PAYMENT',
        provider: 'PAYOS',
        currency: 'VND',
        amount: 4500000,
      });
      mockRepository.markPaymentTransactionSucceeded.mockResolvedValue({
        transaction: { id: 'tx-1', status: 'SUCCEEDED' },
        applied: true,
      });

      const res = await processPayosWebhookUseCase.execute({
        code: '00',
        desc: 'success',
        success: true,
        dataJson: JSON.stringify({
          orderCode: 123,
          reference: 'REF-1',
          paymentLinkId: 'pl-1',
          amount: 4500000,
          currency: 'VND',
          transactionDateTime: '2026-12-05T10:00:00+07:00',
          code: '00',
        }),
        signature: 'good-sig',
      });

      expect(res.success).toBe(true);
      expect(res.status).toBe('SUCCEEDED');
      expect(
        mockRepository.markPaymentTransactionSucceeded,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          paidAt: new Date('2026-12-05T03:00:00Z'),
          paymentTimeSource: 'PAYOS_WEBHOOK',
        }),
      );
    });

    it('does not record a signed webhook when the amount is different', async () => {
      mockPayosGateway.verifyWebhookSignature.mockReturnValue(true);
      mockRepository.findTransactionByOrderCode.mockResolvedValue({
        id: 'tx-1',
        provider: 'PAYOS',
        transactionType: 'PAYMENT',
        status: 'PENDING',
        amount: 4500000,
        currency: 'VND',
      });

      const response = await processPayosWebhookUseCase.execute({
        code: '00',
        desc: 'success',
        success: true,
        dataJson: JSON.stringify({
          code: '00',
          orderCode: 123,
          amount: 1000,
          currency: 'VND',
          reference: 'REF-1',
          paymentLinkId: 'pl-1',
        }),
        signature: 'test-signature',
      });

      expect(response.success).toBe(false);
      expect(
        mockRepository.markPaymentTransactionSucceeded,
      ).not.toHaveBeenCalled();
    });

    it('returns 404 until an invoice has been issued', async () => {
      mockRepository.findOrderById.mockResolvedValue({ id: salesOrderId });
      mockDocuments.findInvoice.mockResolvedValue(undefined);

      await expect(
        getOrderInvoiceUseCase.execute({
          actor: {
            userId: validUserId,
            customerIdentityId: validCustomerIdentityId,
          },
          orderId: salesOrderId,
          includePdf: true,
        }),
      ).rejects.toThrow(NotFoundException);
      expect(mockPdf.download).not.toHaveBeenCalled();
    });

    it('should return totals for an issued invoice', async () => {
      mockRepository.findOrderById.mockResolvedValue({
        id: salesOrderId,
        status: 'COMPLETED',
      });
      mockDocuments.findInvoice.mockResolvedValue({
        assetKey: 'invoice.pdf',
        issuedAt: new Date('2026-11-25T10:00:00Z'),
        snapshot: {
          kind: 'INVOICE',
          data: {
            orderId: salesOrderId,
            orderNo: 'ORD-001',
            invoiceNo: 'INV-ORD-001',
            currency: 'VND',
            totalAmount: 10000000,
            totalPaidAmount: 10000000,
            remainingAmount: 0,
            items: [],
            paymentTransactions: [],
          },
        },
      });

      const res = await getOrderInvoiceUseCase.execute({
        actor: {
          userId: validUserId,
          customerIdentityId: validCustomerIdentityId,
        },
        orderId: salesOrderId,
      });

      expect(res.invoiceNo).toBe('INV-ORD-001');
      expect(res.totalAmount).toBe(10000000);
      expect(res.totalPaidAmount).toBe(10000000);
      expect(res.remainingAmount).toBe(0);
      expect(res.status).toBe('COMPLETED');
      expect(mockPdf.download).not.toHaveBeenCalled();
    });

    it('checks order ownership before reading a PDF even with a valid transaction id', async () => {
      mockRepository.findOrderById.mockResolvedValue(undefined);
      await expect(
        getPaymentReceiptUseCase.execute({
          actor,
          orderId: salesOrderId,
          transactionId: receiptPaymentId,
          includePdf: true,
        }),
      ).rejects.toThrow(NotFoundException);
      expect(mockRepository.findOrderPaymentById).not.toHaveBeenCalled();
      expect(mockDocuments.findReceipt).not.toHaveBeenCalled();
      expect(mockPdf.download).not.toHaveBeenCalled();
    });

    it('reads the issued file for the verified guest who owns the payment', async () => {
      mockRepository.findOrderById.mockResolvedValue({ id: salesOrderId });
      mockRepository.findOrderPaymentById.mockResolvedValue({
        status: 'SUCCEEDED',
        transactionType: 'PAYMENT',
        amount: 10000,
      });
      mockDocuments.findReceipt.mockResolvedValue({
        assetKey: 'receipt.pdf',
        issuedAt: new Date('2026-11-25T10:00:00Z'),
        snapshot: { kind: 'RECEIPT', data: { receiptNo: 'REC-TEST' } },
      });
      const pdf = Buffer.from('%PDF-1.3');
      mockPdf.download.mockResolvedValue(pdf);

      const response = await getPaymentReceiptUseCase.execute({
        actor: { customerIdentityId: validCustomerIdentityId },
        orderId: salesOrderId,
        transactionId: receiptPaymentId,
        includePdf: true,
      });
      expect(mockRepository.findOrderById).toHaveBeenCalledWith(
        salesOrderId,
        validCustomerIdentityId,
      );
      expect(mockPdf.download).toHaveBeenCalledWith('receipt.pdf');
      expect(response.pdfBytes).toEqual(pdf);
    });

    it('should throw NotFoundException if refund target transaction missing', async () => {
      mockRepository.createRefundRequest.mockResolvedValue(undefined);

      await expect(
        createRefundRequestUseCase.execute({
          transactionId: '66666666-6666-4666-8666-666666666666',
          refundAmount: 100000,
          reason: 'Customer request',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('rejects a return refund without an eligible receipt before any write', async () => {
      mockClaimAccess.getReturnReceipt.mockResolvedValue({ eligible: false });
      await expect(
        createRefundRequestUseCase.execute({
          actor,
          claimId,
          transactionId: '66666666-6666-4666-8666-666666666666',
          reason: 'Ring returned',
          refundAmount: 100000,
        }),
      ).rejects.toThrow(ConflictException);
      expect(mockRepository.createRefundRequest).not.toHaveBeenCalled();
    });
  });

  describe('Claim payment attempts', () => {
    const transaction = {
      id: 'claim-payment',
      provider: 'PAYOS',
      providerOrderCode: 123456n,
      amount: 100000,
      currency: 'VND',
      status: 'PENDING',
      paymentStage: 'SERVICE_FEE',
    };

    it('reuses the existing link for a repeated request', async () => {
      mockRepository.beginClaimPaymentAttempt.mockResolvedValue({
        created: false,
        reusable: true,
        transaction: {
          ...transaction,
          metadataJson: {
            checkoutUrl: 'https://pay.example/link',
            qrCode: 'qr',
          },
        },
      });
      await expect(
        createClaimPaymentLinkUseCase.execute({
          actor,
          claimId,
          expectedQuoteId: claimQuoteId,
        }),
      ).resolves.toMatchObject({
        transactionId: transaction.id,
        orderCode: 123456,
        amountDue: 100000,
      });
      expect(mockRepository.beginClaimPaymentAttempt).toHaveBeenCalledWith(
        expect.objectContaining({ expectedQuoteId: claimQuoteId }),
      );
      expect(mockPayosGateway.createPaymentLink).not.toHaveBeenCalled();
    });

    it('reconciles a link when the service quote changed during provider creation', async () => {
      mockRepository.beginClaimPaymentAttempt.mockResolvedValue({
        created: true,
        reusable: true,
        quoteNo: 'SERVICE-1',
        transaction,
      });
      mockRepository.saveOrderPaymentLink.mockResolvedValue({
        transaction,
        supersededQuote: true,
      });
      mockPayosGateway.createPaymentLink.mockResolvedValue({
        orderCode: 123456,
        amount: 100000,
        currency: 'VND',
        paymentLinkId: 'claim-provider-link',
        checkoutUrl: 'https://pay.example/link',
        qrCode: 'qr',
      });
      const providerPayment = {
        id: 'claim-provider-link',
        orderCode: 123456,
        amount: 100000,
        amountPaid: 0,
        amountRemaining: 100000,
      };
      mockPayosGateway.getPaymentInformation.mockResolvedValue({
        ...providerPayment,
        status: 'PENDING',
      });
      mockPayosGateway.cancelPaymentLink.mockResolvedValue({
        ...providerPayment,
        status: 'CANCELLED',
      });
      await expect(
        createClaimPaymentLinkUseCase.execute({
          actor,
          claimId,
          expectedQuoteId: claimQuoteId,
        }),
      ).rejects.toThrow(ConflictException);
      expect(mockPayosGateway.cancelPaymentLink).toHaveBeenCalledWith(123456);
      expect(mockRepository.closeClaimPaymentAttempt).toHaveBeenCalledWith(
        transaction.id,
        'CANCELLED',
      );
      expect(mockRepository.saveOrderPaymentLink).toHaveBeenCalledWith(
        transaction.id,
        expect.objectContaining({ paymentLinkId: 'claim-provider-link' }),
        expect.objectContaining({ claimId, quoteId: claimQuoteId }),
      );
    });

    it('recovers an orphan PayOS link after a crash before the link was saved', async () => {
      const orphan = { ...transaction, id: 'orphan-attempt' };
      const fresh = {
        ...transaction,
        id: 'fresh-attempt',
        providerOrderCode: 123457n,
      };
      mockRepository.beginClaimPaymentAttempt
        .mockResolvedValueOnce({
          created: false,
          reusable: true,
          transaction: orphan,
        })
        .mockResolvedValueOnce({
          created: true,
          reusable: true,
          quoteNo: 'SERVICE-1',
          transaction: fresh,
        });
      const providerPayment = {
        id: 'orphan-provider-link',
        orderCode: 123456,
        amount: 100000,
        amountPaid: 0,
        amountRemaining: 100000,
      };
      mockPayosGateway.getPaymentInformation.mockResolvedValue({
        ...providerPayment,
        status: 'PENDING',
      });
      mockPayosGateway.cancelPaymentLink.mockResolvedValue({
        ...providerPayment,
        status: 'CANCELLED',
      });
      mockPayosGateway.createPaymentLink.mockResolvedValue({
        orderCode: 123457,
        amount: 100000,
        currency: 'VND',
        paymentLinkId: 'fresh-provider-link',
        checkoutUrl: 'https://pay.example/fresh',
        qrCode: 'qr',
      });
      mockRepository.saveOrderPaymentLink.mockResolvedValue({
        transaction: { ...fresh, metadataJson: {} },
        supersededQuote: false,
      });
      await expect(
        createClaimPaymentLinkUseCase.execute({
          actor,
          claimId,
          expectedQuoteId: claimQuoteId,
        }),
      ).resolves.toMatchObject({
        transactionId: 'fresh-attempt',
        orderCode: 123457,
      });
      expect(mockPayosGateway.cancelPaymentLink).toHaveBeenCalledWith(123456);
      expect(mockRepository.closeClaimPaymentAttempt).toHaveBeenCalledWith(
        'orphan-attempt',
        'CANCELLED',
      );
      expect(mockRepository.beginClaimPaymentAttempt).toHaveBeenCalledTimes(2);
      expect(mockPayosGateway.createPaymentLink).toHaveBeenCalledTimes(1);
    });

    it('does not recover a partially paid or mismatched pending link', async () => {
      mockRepository.beginClaimPaymentAttempt.mockResolvedValue({
        created: false,
        reusable: true,
        transaction,
      });
      mockPayosGateway.getPaymentInformation.mockResolvedValue({
        id: 'orphan-provider-link',
        orderCode: 123456,
        amount: 100000,
        amountPaid: 50000,
        amountRemaining: 50000,
        status: 'PENDING',
      });
      await expect(
        createClaimPaymentLinkUseCase.execute({
          actor,
          claimId,
          expectedQuoteId: claimQuoteId,
        }),
      ).rejects.toThrow(ConflictException);
      expect(mockPayosGateway.cancelPaymentLink).not.toHaveBeenCalled();
      expect(mockRepository.closeClaimPaymentAttempt).not.toHaveBeenCalled();
    });

    it('holds the reserved code after an indeterminate provider response', async () => {
      mockRepository.beginClaimPaymentAttempt.mockResolvedValue({
        created: false,
        reusable: true,
        transaction,
      });
      mockPayosGateway.getPaymentInformation.mockResolvedValue(null);
      await expect(
        createClaimPaymentLinkUseCase.execute({
          actor,
          claimId,
          expectedQuoteId: claimQuoteId,
        }),
      ).rejects.toThrow(ServiceUnavailableException);
      expect(mockPayosGateway.getPaymentInformation).toHaveBeenCalledWith(
        123456,
      );
      expect(mockPayosGateway.createPaymentLink).not.toHaveBeenCalled();
      expect(mockRepository.closeClaimPaymentAttempt).not.toHaveBeenCalled();
    });
  });
});

// final-quote-pay-to-confirm (Kiệt, 2026-12-11): the paid P2 records the Final Confirmation.
describe('acceptFinalQuoteByPaymentInTransaction', () => {
  const ORDER = '11111111-1111-4111-8111-111111111111';
  const OWNER = '22222222-2222-4222-8222-222222222222';
  const QUOTE = '33333333-3333-4333-8333-333333333333';
  const RING = '44444444-4444-4444-8444-444444444444';
  const VERSION = '55555555-5555-4555-8555-555555555555';
  function tx(orderStatus = 'AWAITING_P2', quoteStatus = 'ISSUED') {
    return {
      orders: {
        findUnique: jest.fn().mockResolvedValue({
          status: orderStatus,
          current_quote_id: QUOTE,
          owner_customer_identity_id: OWNER,
        }),
      },
      quotes: {
        findUnique: jest.fn().mockResolvedValue({
          id: QUOTE,
          quote_type: 'FINAL',
          status: quoteStatus,
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      $queryRaw: jest.fn().mockResolvedValue([]),
      ring_items: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: RING,
            current_version_id: VERSION,
            ring_item_versions_ring_items_current_version_idToring_item_versions:
              {
                id: VERSION,
                ring_item_id: RING,
                status: 'MANAGER_APPROVED',
                version_no: 1,
                customer_confirmed_at: null, // two-step: Confirm design was skipped
                personalization_package: 'FINGERPRINT',
                template_variant_id: 'tv',
                target_size: 12,
                preview_snapshot_json: null,
                ring_item_version_gemstones: [],
              },
          },
        ]),
      },
      quote_items: {
        findFirst: jest.fn().mockResolvedValue({
          metadata_json: { finalQuoteRingItemVersions: { [RING]: VERSION } },
        }),
      },
      final_confirmations: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        create: jest.fn().mockResolvedValue({}),
      },
      ring_item_versions: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
  }

  it('accepts the ISSUED quote for the order owner and records the confirmation', async () => {
    const t = tx();
    await acceptFinalQuoteByPaymentInTransaction(t as never, ORDER);
    expect(t.quotes.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: QUOTE, order_id: ORDER, status: 'ISSUED' },
        data: expect.objectContaining({
          status: 'ACCEPTED',
          accepted_by_customer_identity_id: OWNER,
        }) as unknown,
      }),
    );
    const confirmation: unknown = expect.objectContaining({
      order_id: ORDER,
      quote_id: QUOTE,
      confirmed_by_customer_identity_id: OWNER,
      status: 'ACTIVE',
      final_confirmation_items: {
        create: [{ ring_item_id: RING, ring_item_version_id: VERSION }],
      },
    });
    expect(t.final_confirmations.create).toHaveBeenCalledWith({
      data: confirmation,
    });
    // final-quote-two-step: the paid P2 also confirms the design of each ring.
    expect(t.ring_item_versions.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: [VERSION] }, customer_confirmed_at: null },
      }),
    );
  });

  it('leaves an already accepted quote and other statuses alone', async () => {
    for (const t of [
      tx('AWAITING_P2', 'ACCEPTED'),
      tx('AWAITING_FINAL_CONFIRMATION'),
    ]) {
      await acceptFinalQuoteByPaymentInTransaction(t as never, ORDER);
      expect(t.quotes.updateMany).not.toHaveBeenCalled();
      expect(t.final_confirmations.create).not.toHaveBeenCalled();
    }
  });

  it('lets the customer reject in AWAITING_P2 only before a P2 payment starts', async () => {
    const reject = (paymentStarted: boolean) => {
      const t = {
        ...tx(),
        orders: {
          findUnique: jest.fn().mockResolvedValue({
            status: 'AWAITING_P2',
            current_quote_id: QUOTE,
          }),
          update: jest.fn().mockResolvedValue({}),
        },
        payment_transactions: {
          findFirst: jest
            .fn()
            .mockResolvedValue(paymentStarted ? { id: 'p2' } : null),
        },
      };
      const prisma = {
        $transaction: (run: (client: unknown) => unknown) => run(t),
      };
      return {
        t,
        run: new PrismaOrderingQuotesDelegate(prisma as never).rejectFinalQuote(
          ORDER,
          QUOTE,
          'Giá cao',
          OWNER,
        ),
      };
    };
    const started = reject(true);
    await expect(started.run).rejects.toThrow('P2_PAYMENT_STARTED');
    expect(started.t.quotes.updateMany).not.toHaveBeenCalled();
    const open = reject(false);
    await expect(open.run).resolves.toBe('DESIGN_IN_PROGRESS');
    expect(open.t.quotes.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'REJECTED' }) as unknown,
      }),
    );
  });

  it('refuses a quote that no longer matches the current ring versions', async () => {
    const t = tx();
    t.quote_items.findFirst.mockResolvedValue({
      metadata_json: { finalQuoteRingItemVersions: { [RING]: 'old' } },
    });
    await expect(
      acceptFinalQuoteByPaymentInTransaction(t as never, ORDER),
    ).rejects.toThrow('does not match');
    expect(t.final_confirmations.create).not.toHaveBeenCalled();
  });
});
