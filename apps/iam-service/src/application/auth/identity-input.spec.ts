import { BadRequestException } from '@nestjs/common';
import {
  normalizeEmail,
  normalizeFullName,
  normalizePhone,
  toPhoneSearch,
} from './identity-input';

describe('normalizePhone', () => {
  it.each([
    '0912345678',
    '84912345678',
    '+84912345678',
    '+840912345678',
    ' 091 234-5678 ',
    '(091) 234.5678',
  ])('stores %p as +84912345678', (phone) => {
    expect(normalizePhone(phone)).toBe('+84912345678');
  });

  it('keeps a foreign number that has its + prefix', () => {
    expect(normalizePhone('+1 415 555 2671')).toBe('+14155552671');
  });

  it.each(['', '912345678', '14155552671', '09123', '+84012', 'abc', '+'])(
    'refuses %p',
    (phone) => {
      expect(() => normalizePhone(phone)).toThrow(BadRequestException);
    },
  );
});

describe('toPhoneSearch', () => {
  it('turns a local prefix into the stored form', () => {
    expect(toPhoneSearch('0912')).toBe('+84912');
    expect(toPhoneSearch('+84 912')).toBe('+84912');
    expect(toPhoneSearch('345678')).toBe('345678');
  });

  it('gives nothing for text that is not a phone', () => {
    expect(toPhoneSearch('nguyen')).toBeUndefined();
    expect(toPhoneSearch('09')).toBeUndefined();
  });
});

describe('normalizeEmail and normalizeFullName', () => {
  it('lower-cases the email and collapses spaces in the name', () => {
    expect(normalizeEmail(' Ada@Example.TEST ')).toBe('ada@example.test');
    expect(normalizeFullName('  Ada   Lovelace ')).toBe('Ada Lovelace');
  });

  it('refuses an invalid email and an empty or too long name', () => {
    expect(() => normalizeEmail('ada')).toThrow(BadRequestException);
    expect(() => normalizeFullName('   ')).toThrow(BadRequestException);
    expect(() => normalizeFullName('a'.repeat(151))).toThrow(
      BadRequestException,
    );
  });
});
