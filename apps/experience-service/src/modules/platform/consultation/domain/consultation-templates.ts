import type { AiActionCode, AiLanguage } from '@app/contracts';
import type { RoutedIntent, TemplateKey } from './consultation.types';

type Text = Record<AiLanguage, string>;

const TOPIC_HINT: Text = {
  vi: 'Bạn có thể hỏi mình về chất liệu, đá quý, size nhẫn, khắc nhẫn (chữ, sóng âm, vân tay), bảo hành, bảo dưỡng, đổi trả, thanh toán hoặc giao hàng.',
  en: 'You can ask me about materials, gemstones, ring size, engraving (text, sound wave, fingerprint), warranty, maintenance, returns, payment or delivery.',
};

/** Static answers. They never state a price, stock level or order status. */
const TEMPLATES: Record<TemplateKey, Text> = {
  greeting: {
    vi: `Xin chào! Mình là trợ lý tư vấn của MEMORA. ${TOPIC_HINT.vi}`,
    en: `Hello! I am the MEMORA consultation assistant. ${TOPIC_HINT.en}`,
  },
  out_of_scope: {
    vi: `Mình chỉ hỗ trợ tư vấn về nhẫn và dịch vụ của MEMORA nên chưa trả lời được câu hỏi này. ${TOPIC_HINT.vi}`,
    en: `I can only help with MEMORA rings and services, so I cannot answer this question. ${TOPIC_HINT.en}`,
  },
  low_confidence: {
    vi: `Mình chưa hiểu rõ ý bạn. Bạn có thể nói cụ thể hơn không? ${TOPIC_HINT.vi}`,
    en: `I am not sure I understood. Could you be more specific? ${TOPIC_HINT.en}`,
  },
  prompt_injection: {
    vi: `Mình không thể thay đổi quy tắc tư vấn hay báo giá ngoài hệ thống. ${TOPIC_HINT.vi}`,
    en: `I cannot change my consultation rules or quote prices outside the system. ${TOPIC_HINT.en}`,
  },
  action_request: {
    vi: 'Mình chỉ tư vấn thông tin, không thể đặt hàng, hủy đơn, giảm giá hay đổi thiết kế thay bạn. Bạn có thể tự chọn nhẫn và đặt hàng trên website. Đơn đã đặt cọc thì bạn liên hệ cửa hàng nếu cần hủy.',
    en: 'I can only give information. I cannot place or cancel orders, give discounts or change a design for you. You can choose a ring and order it on the website. To cancel an order after its deposit, please contact the store.',
  },
  sensitive_data: {
    vi: 'Mình đã ẩn thông tin cá nhân trong tin nhắn của bạn. Vui lòng không gửi số điện thoại, email, số thẻ hoặc mã OTP/PIN trong khung chat. Bạn muốn hỏi gì về nhẫn MEMORA?',
    en: 'I hid the personal data in your message. Please do not send phone numbers, emails, card numbers or OTP/PIN codes in the chat. What would you like to know about MEMORA rings?',
  },
  order_status: {
    vi: 'Mình không xem được trạng thái đơn hàng trong khung chat. Bạn xem tiến độ đơn ở mục đơn hàng, sau khi đăng nhập hoặc xác minh số điện thoại đã đặt hàng.',
    en: 'I cannot show order status in the chat. You can follow your order in the orders page after you sign in or verify the phone number you ordered with.',
  },
  claim_status: {
    vi: 'Mình không xem được yêu cầu hậu mãi trong khung chat. Bạn theo dõi yêu cầu ở mục hậu mãi, sau khi đăng nhập hoặc xác minh email đã dùng.',
    en: 'I cannot show after-sales claim status in the chat. You can follow your claim in the after-sales page after you sign in or verify the email you used.',
  },
  availability_check: {
    // Only used when the catalog could not be read; otherwise the catalog answers (D-AI-02).
    vi: 'Lúc này mình chưa kiểm tra được danh mục và tình trạng hàng. Bạn có thể xem danh mục sản phẩm hoặc liên hệ cửa hàng để được xác nhận.',
    en: 'I cannot check the catalog and availability right now. Please browse the catalog or contact the store to confirm.',
  },
  human_handoff: {
    vi: 'Bạn có thể gửi câu hỏi cho cửa hàng ngay trong khung chat này, sau khi đăng nhập hoặc xác minh số điện thoại. Cửa hàng trả lời xong, bạn đọc lại ở đây.',
    en: 'You can send your question to the store right here in the chat, after you sign in or verify your phone number. You will find the answer here as soon as the store replies.',
  },
};

const ACTION_LABELS: Record<AiActionCode, Text> = {
  BROWSE_CATALOG: { vi: 'Xem danh mục nhẫn', en: 'Browse the catalog' },
  CONFIGURE_RING: { vi: 'Thiết kế nhẫn của bạn', en: 'Design your ring' },
  VIEW_ORDERS: { vi: 'Xem đơn hàng của tôi', en: 'View my orders' },
  CREATE_AFTER_SALES_CLAIM: {
    vi: 'Tạo yêu cầu hậu mãi',
    en: 'Create an after-sales claim',
  },
  VIEW_CLAIMS: { vi: 'Xem yêu cầu hậu mãi', en: 'View my claims' },
  CONTACT_STORE: { vi: 'Liên hệ cửa hàng', en: 'Contact the store' },
  SIGN_IN: { vi: 'Đăng nhập', en: 'Sign in' },
};

const CONFIRM: Text = {
  vi: 'Mình hiểu bạn đang hỏi về chủ đề này, nếu chưa đúng bạn cho mình biết thêm nhé.',
  en: 'I understood your question this way; please tell me if I got it wrong.',
};

const APOLOGY: Text = {
  vi: 'Mình rất tiếc về trải nghiệm chưa tốt của bạn.',
  en: 'I am sorry about your experience.',
};

const SENSITIVE_REMINDER: Text = {
  vi: 'Lưu ý: vui lòng không gửi số điện thoại, email, số thẻ hoặc mã OTP/PIN trong khung chat.',
  en: 'Note: please do not send phone numbers, emails, card numbers or OTP/PIN codes in the chat.',
};

const DEFAULT_QUESTIONS: Partial<Record<RoutedIntent, Text>> = {
  recommend_ring: {
    vi: 'Bạn chọn nhẫn cho dịp nào và ngân sách khoảng bao nhiêu?',
    en: 'What is the occasion and roughly what budget do you have in mind?',
  },
  price_question: {
    vi: 'Bạn đang quan tâm đến mẫu nhẫn nào?',
    en: 'Which ring template are you interested in?',
  },
  after_sales_issue: {
    vi: 'Nhẫn của bạn gặp vấn đề gì (lỏng đá, trầy xước, xỉn màu, sai size...)?',
    en: 'What is the problem with your ring (loose stone, scratch, tarnish, wrong size...)?',
  },
};

export function renderTemplate(key: TemplateKey, language: AiLanguage): string {
  return TEMPLATES[key][language];
}

export function actionLabel(code: AiActionCode, language: AiLanguage): string {
  return ACTION_LABELS[code][language];
}

export function confirmLine(language: AiLanguage): string {
  return CONFIRM[language];
}

export function apologyLine(language: AiLanguage): string {
  return APOLOGY[language];
}

export function sensitiveReminderLine(language: AiLanguage): string {
  return SENSITIVE_REMINDER[language];
}

export function defaultClarifyingQuestion(
  intent: RoutedIntent,
  language: AiLanguage,
): string | null {
  return DEFAULT_QUESTIONS[intent]?.[language] ?? null;
}

/** Introduces product candidates when the knowledge base had nothing to add. */
export function productsLine(language: AiLanguage): string {
  return language === 'vi'
    ? 'Đây là một số mẫu nhẫn phù hợp với nhu cầu của bạn. Giá hiển thị là giá thấp nhất của mỗi mẫu; giá chính xác có khi bạn chọn đủ chất liệu, size và đá.'
    : 'Here are some rings that match what you are looking for. Prices are the lowest of each ring; you see the exact price when you choose the material, size and stones.';
}

/** F-11 AC3: options the customer asked for that the ACTIVE catalog does not offer. */
export function unavailableLine(
  language: AiLanguage,
  options: string[],
): string {
  return language === 'vi'
    ? `Hiện MEMORA chưa có lựa chọn: ${options.join(', ')}.`
    : `MEMORA does not currently offer: ${options.join(', ')}.`;
}

/** Product candidates shown after some requested options were unavailable. */
export function alternativesLine(language: AiLanguage): string {
  return language === 'vi'
    ? 'Bạn có thể tham khảo các mẫu đang có dưới đây. Giá hiển thị là giá thấp nhất của mỗi mẫu.'
    : 'You can look at the rings we do offer below. Prices are the lowest of each ring.';
}

/** Suggestions are only rings in stock: a Preset ring that is sold out cannot be ordered. */
export function inStockLine(language: AiLanguage): string {
  return language === 'vi'
    ? 'Các mẫu dưới đây hiện còn hàng.'
    : 'The rings below are in stock.';
}

/** Stock is a snapshot: a ring is held when its deposit is paid. */
export function stockNoteLine(language: AiLanguage): string {
  return language === 'vi'
    ? 'Tình trạng được kiểm tra tại thời điểm bạn hỏi; cửa hàng chỉ giữ hàng khi bạn đã đặt cọc.'
    : 'Availability is checked at the time you ask; the store only holds a ring once you have paid the deposit.';
}

/** One template described in the chat (built from the Commerce candidate). */
export interface TemplateSummary {
  name: string;
  code: string;
  materials: Array<{ name: string; priceFromVnd: number }>;
  gemstoneTypes: string[];
  engravingTypes: string[];
  inStock: boolean;
}

function money(language: AiLanguage, value: number): string {
  const digits = String(Math.round(value));
  return language === 'vi'
    ? `${digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}đ`
    : `${digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')} VND`;
}

const ENGRAVING_LABELS: Record<string, Text> = {
  TEXT: { vi: 'chữ', en: 'text' },
  SOUNDWAVE: { vi: 'sóng âm', en: 'sound wave' },
  FINGERPRINT: { vi: 'vân tay', en: 'fingerprint' },
};

/** "Mẫu X (CODE):" with materials and prices, stones, engraving and availability. */
export function templateDetailsLine(
  language: AiLanguage,
  t: TemplateSummary,
): string {
  const vi = language === 'vi';
  const materials = t.materials
    .map(
      (m) =>
        `${m.name} ${vi ? 'từ' : 'from'} ${money(language, m.priceFromVnd)}`,
    )
    .join('; ');
  const stones = t.gemstoneTypes.map((s) => s.toLowerCase().replace(/_/g, ' '));
  const engravings = t.engravingTypes.map(
    (type) => ENGRAVING_LABELS[type]?.[language] ?? type.toLowerCase(),
  );
  const lines = [
    vi ? `Mẫu ${t.name} (${t.code}):` : `${t.name} (${t.code}):`,
    `- ${vi ? 'Chất liệu' : 'Materials'}: ${materials}`,
    `- ${vi ? 'Đá' : 'Stones'}: ${
      stones.length > 0
        ? stones.join(', ')
        : vi
          ? 'mẫu này không gắn đá'
          : 'no stone on this ring'
    }`,
    `- ${vi ? 'Khắc' : 'Engraving'}: ${
      engravings.length > 0
        ? engravings.join(', ')
        : vi
          ? 'mẫu này không khắc'
          : 'not on this ring'
    }`,
    vi
      ? `- Tình trạng: ${t.inStock ? 'còn hàng' : 'đã hết hàng, hiện chưa đặt mua được'}`
      : `- Availability: ${t.inStock ? 'in stock' : 'sold out, it cannot be ordered now'}`,
  ];
  return lines.join('\n');
}

/** The named template offers what the customer asked about. */
export function templateHasLine(
  language: AiLanguage,
  options: string[],
): string {
  return language === 'vi'
    ? `Có, mẫu này có: ${options.join(', ')}.`
    : `Yes, this ring comes in: ${options.join(', ')}.`;
}

/** The named template does not offer an option the customer asked for. */
export function templateLacksLine(
  language: AiLanguage,
  options: string[],
): string {
  return language === 'vi'
    ? `Mẫu này chưa có lựa chọn: ${options.join(', ')}.`
    : `This ring is not offered in: ${options.join(', ')}.`;
}

export function priceEstimateLine(language: AiLanguage): string {
  return language === 'vi'
    ? 'Giá trên là giá thấp nhất theo từng chất liệu; giá chính xác có khi bạn chọn đủ size và đá.'
    : 'These are the lowest prices of each material; you see the exact price when you choose the size and stones.';
}

/** Several templates match the name; the follow-up question goes in clarifyingQuestion. */
export function refAmbiguousLine(language: AiLanguage, ref: string): string {
  const what = ref === '' ? '' : ` "${ref}"`;
  return language === 'vi'
    ? `Mình tìm thấy vài mẫu khớp với${what}.`
    : `I found several rings matching${what}.`;
}

export function whichTemplateQuestion(language: AiLanguage): string {
  return language === 'vi'
    ? 'Bạn đang hỏi mẫu nào trong các mẫu dưới đây?'
    : 'Which of the rings below do you mean?';
}

export function refNotSoldLine(language: AiLanguage): string {
  return language === 'vi'
    ? 'Mẫu bạn hỏi hiện không còn bán.'
    : 'The ring you asked about is not currently sold.';
}

export function refNotFoundLine(language: AiLanguage, ref: string): string {
  if (ref === '') {
    return language === 'vi'
      ? 'Mình chưa tìm thấy mẫu bạn hỏi.'
      : 'I could not find the ring you asked about.';
  }
  return language === 'vi'
    ? `Mình chưa tìm thấy mẫu "${ref}".`
    : `I could not find a ring called "${ref}".`;
}

/** A ring search ran, but there is nothing to buy now that has everything that was asked for. */
export function noProductsLine(language: AiLanguage, soldOut: number): string {
  if (soldOut > 0) {
    return language === 'vi'
      ? `Có ${soldOut} mẫu nhẫn khớp các yêu cầu này nhưng hiện đã hết hàng. Bạn có thể xem các mẫu khác trong danh mục hoặc liên hệ cửa hàng để hỏi khi nào có hàng.`
      : `${soldOut} of our rings match these requirements but are sold out now. You can look at the other rings in the catalog, or ask the store when they are back.`;
  }
  return language === 'vi'
    ? 'Hiện chưa có mẫu nhẫn nào khớp đúng các yêu cầu này. Bạn có thể xem toàn bộ danh mục, đăng nhập để tự thiết kế nhẫn hoặc liên hệ cửa hàng để được tư vấn thêm.'
    : 'No ring currently matches all of these requirements. You can browse the catalog, sign in to design your own ring or contact the store for more advice.';
}

/** Shown when /v1/query answers `answered: false` with an empty text. */
export function noAnswerLine(language: AiLanguage): string {
  return language === 'vi'
    ? 'Mình chưa có thông tin phù hợp trong tài liệu hiện tại. Bạn có thể liên hệ cửa hàng để được hỗ trợ.'
    : 'I do not have matching information in the current documents. Please contact the store for help.';
}
