import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import type { CartDraftRecord } from './cart.repository';
import {
  assertCartMemoryAllowed,
  assertDraftOwnership,
  assertShareLinkDraftOwnership,
  validateCartActor,
} from './cart.validation';

describe('cart.validation', () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  const guestSessionId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

  it('rejects Memory for NONE and preserves the available configurations', () => {
    expect(() => assertCartMemoryAllowed('NONE', true)).toThrow(
      BadRequestException,
    );
    expect(() => assertCartMemoryAllowed('NONE', false)).not.toThrow();
    expect(() => assertCartMemoryAllowed('FINGERPRINT', true)).not.toThrow();
    expect(() => assertCartMemoryAllowed('SOUNDWAVE', true)).not.toThrow();
  });

  describe('validateCartActor', () => {
    it('should accept USER actor', () => {
      expect(validateCartActor({ userId })).toEqual({ userId });
    });

    it('should accept GUEST_SESSION actor', () => {
      expect(validateCartActor({ guestSessionId })).toEqual({
        guestSessionId,
      });
    });

    it('should reject missing or unsupported actor', () => {
      expect(() => validateCartActor({})).toThrow(BadRequestException);
    });
  });

  describe('draft ownership', () => {
    const baseDraft: CartDraftRecord = {
      id: 'draft-1',
      cartOwnerUserId: 'user-1',
      cartGuestSessionId: 'guest-1',
      cartStatus: 'ACTIVE',
      templateVariantId: 'var-1',
      targetSize: 12,
      personalizationPackage: 'NONE',
      memoryEnabled: false,
      gemstoneConfigJson: [],
      estimatedPrice: 1000000,
      currency: 'VND',
      status: 'IN_CART',
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    it('requires the share actor to match the explicit draft owner and actor type', () => {
      const owned = { ...baseDraft, ownerUserId: 'user-1' };
      const guest = { ...baseDraft, guestSessionId: 'guest-1' };
      expect(() =>
        assertShareLinkDraftOwnership(owned, { userId: 'user-1' }),
      ).not.toThrow();
      expect(() =>
        assertShareLinkDraftOwnership(guest, { guestSessionId: 'guest-1' }),
      ).not.toThrow();
      expect(() =>
        assertShareLinkDraftOwnership(guest, {
          guestSessionId: 'different-guest',
        }),
      ).toThrow(ForbiddenException);
      expect(() =>
        assertShareLinkDraftOwnership(guest, { userId: 'user-1' }),
      ).toThrow(ForbiddenException);
      expect(() =>
        assertShareLinkDraftOwnership(owned, { guestSessionId: 'guest-1' }),
      ).toThrow(ForbiddenException);
      expect(() =>
        assertShareLinkDraftOwnership(baseDraft, { userId: 'user-1' }),
      ).toThrow(ForbiddenException);
    });

    it('should allow matching user or guest owner', () => {
      expect(() =>
        assertDraftOwnership(baseDraft, { userId: 'user-1' }),
      ).not.toThrow();
      expect(() =>
        assertDraftOwnership(baseDraft, { guestSessionId: 'guest-1' }),
      ).not.toThrow();
    });

    it('should throw ForbiddenException for non-owner', () => {
      expect(() =>
        assertDraftOwnership(baseDraft, { userId: 'user-2' }),
      ).toThrow(ForbiddenException);
    });

    it('rejects drafts from an expired or abandoned cart even for the owner', () => {
      expect(() =>
        assertDraftOwnership(
          { ...baseDraft, cartExpiresAt: new Date(0) },
          { userId: 'user-1' },
        ),
      ).toThrow(ConflictException);
      expect(() =>
        assertDraftOwnership(
          { ...baseDraft, cartStatus: 'ABANDONED' },
          { userId: 'user-1' },
        ),
      ).toThrow(ConflictException);
    });
  });
});
