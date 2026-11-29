export type SensitiveKind = 'email' | 'card' | 'phone' | 'code';

export interface MaskResult {
  /** Text safe to send to an LLM and to store. */
  text: string;
  sensitive: boolean;
  kinds: SensitiveKind[];
}

const EMAIL =
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
// 13-19 digits, optionally separated by single spaces or dashes (card-like run).
const CARD = /(?<![\d])\d(?:[ -]?\d){12,18}(?![\d])/g;
// VN mobile/landline: 0 or +84 followed by 9 digits, separators tolerated.
const PHONE = /(?<![\d])(?:\+84|0)(?:[ .-]?\d){9}(?![\d])/g;
// Keyword first: "mã OTP là 123456", "PIN: 4321", "ma xac thuc 889900".
const CODE_AFTER_KEYWORD =
  /(?<![\p{L}\p{N}])(otp|pin|mã|ma)(?![\p{L}\p{N}])([^\d\n]{0,20}?)(?<![\d])(\d{4,6})(?![\d])/giu;
// Code first, only with an explicit OTP/PIN keyword right after: "123456 là otp".
const CODE_BEFORE_KEYWORD =
  /(?<![\d])(\d{4,6})(?![\d])([^\d\n]{0,12}?)(?<![\p{L}\p{N}])(otp|pin)(?![\p{L}\p{N}])/giu;
// "mã đơn hàng 123456", "mã giảm giá 2024" are references, not secrets.
const NON_SECRET_GAP =
  /đơn|don\b|sản phẩm|san pham|giảm|giam|voucher|khuyến|khuyen|coupon|order|product|sku|template|mẫu|mau\b/iu;

/**
 * Masks personal data before any LLM call and before storage (AI-INT pre-check,
 * NFR-S-01). Rules only, no LLM. A price such as "10 triệu", a ring size such as
 * "size 12" or a purity such as "18K" is never matched.
 */
export function maskSensitiveData(input: string): MaskResult {
  const kinds = new Set<SensitiveKind>();
  let text = input;

  text = text.replace(EMAIL, () => {
    kinds.add('email');
    return '[email]';
  });
  text = text.replace(CARD, () => {
    kinds.add('card');
    return '[card]';
  });
  text = text.replace(PHONE, () => {
    kinds.add('phone');
    return '[phone]';
  });
  text = text.replace(
    CODE_AFTER_KEYWORD,
    (match: string, keyword: string, gap: string) => {
      if (NON_SECRET_GAP.test(gap)) {
        return match;
      }
      kinds.add('code');
      return `${keyword}${gap}[code]`;
    },
  );
  text = text.replace(
    CODE_BEFORE_KEYWORD,
    (_match: string, _code: string, gap: string, keyword: string) => {
      kinds.add('code');
      return `[code]${gap}${keyword}`;
    },
  );

  return { text, sensitive: kinds.size > 0, kinds: [...kinds] };
}
