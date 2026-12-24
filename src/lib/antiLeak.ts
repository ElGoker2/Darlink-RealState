import type { Locale } from '../contexts/AppPreferencesContext';

export type LeakCategory =
  | 'phone_digits'
  | 'phone_words'
  | 'external_link'
  | 'off_platform_meetup';

export interface AntiLeakResult {
  isFlagged: boolean;
  categories: LeakCategory[];
  reasons: string[];
}

const ARABIC_DIGIT_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
  '０': '0',
  '１': '1',
  '２': '2',
  '３': '3',
  '４': '4',
  '５': '5',
  '６': '6',
  '７': '7',
  '８': '8',
  '９': '9',
};

const SPOKEN_NUMBERS: Record<string, string> = {
  صفر: '0',
  زيرو: '0',
  واحد: '1',
  وان: '1',
  اتنين: '2',
  اثنين: '2',
  تنين: '2',
  تو: '2',
  تلاتة: '3',
  تلاته: '3',
  ثلاثة: '3',
  ثلاثه: '3',
  تري: '3',
  اربعة: '4',
  اربعه: '4',
  أربعة: '4',
  أربعه: '4',
  فور: '4',
  خمسة: '5',
  خمسه: '5',
  فايف: '5',
  ستة: '6',
  سته: '6',
  سكس: '6',
  سبعة: '7',
  سبعه: '7',
  سفن: '7',
  تمانية: '8',
  تمانيه: '8',
  ثمانية: '8',
  ثمانيه: '8',
  ايت: '8',
  تسعة: '9',
  تسعه: '9',
  ناين: '9',
  zero: '0',
  oh: '0',
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
};

const EXTERNAL_CONTACT_PATTERNS: RegExp[] = [
  /\bwa\.me\b/i,
  /whatsapp/i,
  /واتس(\s*اب)?/i,
  /وتس(\s*اب)?/i,
  /\bt\.me\b/i,
  /telegram/i,
  /تلجرام|تليجرام/i,
  /facebook\.com|fb\.com/i,
  /فيسبوك|فيس\s*بوك/i,
  /instagram\.com/i,
  /انستجرام|انستا/i,
  /snapchat|سناب\s*شات/i,
  /https?:\/\/\S+/i,
  /www\.\S+/i,
  /mailto:/i,
  /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i,
];

const OFF_PLATFORM_PATTERNS: RegExp[] = [
  /نتقابل\s*(بره|برا|خارج)/i,
  /(خارج|بره|برا)\s*(التطبيق|المنصة|الموقع|الأبلكيشن)/i,
  /(كلمني|تواصل)\s*(بره|برا|خاص|مباشرة|مباشر)/i,
  /(ابعت|ارسلي|هات|ديني)\s*(رقمك|تليفونك|موبايلك|واتسك|الرقم)/i,
  /(رقمي|تليفوني|موبايلي)\s*(هو|اهو|:\s*)/i,
  /meet\s*(outside|off\s*platform)/i,
  /call\s*me\s*(directly|outside)/i,
  /dm\s*me\s*on/i,
  /send\s*(your\s*)?(number|whatsapp|phone)/i,
];

function normalizeArabicDigits(input: string): string {
  return input
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\u0640\u064B-\u065F\u0670]/g, '')
    .toLowerCase()
    .split('')
    .map((ch) => ARABIC_DIGIT_MAP[ch] ?? ch)
    .join('');
}

function countWordNumbersSequence(input: string): number {
  const cleaned = normalizeArabicDigits(input).replace(/[^\p{L}\p{N}\s]/gu, ' ');
  const tokens = cleaned.split(/\s+/).filter(Boolean);

  let currentRun = 0;
  let maxRun = 0;

  for (const token of tokens) {
    if (token in SPOKEN_NUMBERS || /^[0-9]$/.test(token)) {
      currentRun += 1;
      if (currentRun > maxRun) maxRun = currentRun;
    } else {
      currentRun = 0;
    }
  }

  return maxRun;
}

export function inspectMessageAntiLeak(
  body: string,
  locale: Locale = 'ar'
): AntiLeakResult {
  const normalized = normalizeArabicDigits(body);
  const digitsOnly = normalized.replace(/[^0-9]/g, '');

  const categories: LeakCategory[] = [];
  const reasons: string[] = [];

  if (
    /(01[0125]\d{8}|0020\d{9,10}|201[0125]\d{8}|05\d{8}|9665\d{8}|\d{8,})/.test(
      digitsOnly
    )
  ) {
    categories.push('phone_digits');
    reasons.push(
      locale === 'ar'
        ? 'تم رصد رقم هاتف (أرقام متصلة أو مفصولة بمسافات/رموز).'
        : 'Phone number detected (plain, Arabic-Indic, or spaced digits).'
    );
  }

  if (countWordNumbersSequence(body) >= 5) {
    categories.push('phone_words');
    reasons.push(
      locale === 'ar'
        ? 'تم رصد محاولة كتابة رقم هاتف بالحروف العربية أو الإنجليزية.'
        : 'Spelled-out phone number detected in Arabic or English words.'
    );
  }

  if (EXTERNAL_CONTACT_PATTERNS.some((pattern) => pattern.test(normalized))) {
    categories.push('external_link');
    reasons.push(
      locale === 'ar'
        ? 'تم رصد رابط أو وسيلة تواصل خارجية (واتساب، بريد، أو شبكات تواصل).'
        : 'External link, email, or messaging handle detected.'
    );
  }

  if (OFF_PLATFORM_PATTERNS.some((pattern) => pattern.test(normalized))) {
    categories.push('off_platform_meetup');
    reasons.push(
      locale === 'ar'
        ? 'تم رصد عبارة تحاول نقل التواصل أو المقابلة خارج المنصة.'
        : 'Attempt to move communication or meet off-platform detected.'
    );
  }

  return {
    isFlagged: categories.length > 0,
    categories,
    reasons,
  };
}
