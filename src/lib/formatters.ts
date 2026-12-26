import type { Locale } from '../contexts/AppPreferencesContext';

export function formatCurrencyEGP(amount: number, locale: Locale = 'ar'): string {
  const formatted = new Intl.NumberFormat(locale === 'ar' ? 'ar-EG' : 'en-US', {
    maximumFractionDigits: 0,
  }).format(amount);
  return locale === 'ar' ? `${formatted} ج.م` : `${formatted} EGP`;
}

export function formatDateTimeLocalized(
  isoString: string,
  locale: Locale = 'ar'
): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export function formatRelativeTimeLocalized(
  isoString: string,
  locale: Locale = 'ar'
): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  const diffSeconds = Math.round((Date.now() - date.getTime()) / 1000);
  if (diffSeconds < 60) return locale === 'ar' ? 'الآن' : 'Just now';
  if (diffSeconds < 3600) {
    const mins = Math.floor(diffSeconds / 60);
    return locale === 'ar' ? `منذ ${mins} د` : `${mins}m ago`;
  }
  if (diffSeconds < 86400) {
    const hours = Math.floor(diffSeconds / 3600);
    return locale === 'ar' ? `منذ ${hours} س` : `${hours}h ago`;
  }
  const days = Math.floor(diffSeconds / 86400);
  return locale === 'ar' ? `منذ ${days} ي` : `${days}d ago`;
}

export function getInitials(name: string | null | undefined): string {
  if (!name) return 'A';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return `${parts[0].slice(0, 1)}${parts[1].slice(0, 1)}`.toUpperCase();
}

const ARABIC_INDIC_DIGIT_OFFSET = 0x0660;
const EASTERN_ARABIC_DIGIT_OFFSET = 0x06f0;

export function normalizeDigitsToAscii(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if (code >= 48 && code <= 57) {
      out += raw[i];
    } else if (code >= ARABIC_INDIC_DIGIT_OFFSET && code <= ARABIC_INDIC_DIGIT_OFFSET + 9) {
      out += String(code - ARABIC_INDIC_DIGIT_OFFSET);
    } else if (code >= EASTERN_ARABIC_DIGIT_OFFSET && code <= EASTERN_ARABIC_DIGIT_OFFSET + 9) {
      out += String(code - EASTERN_ARABIC_DIGIT_OFFSET);
    }
  }
  return out;
}

export function formatGroupedDots(rawDigits: string): string {
  const digits = normalizeDigitsToAscii(rawDigits).replace(/^0+(?=\d)/, '');
  if (!digits) return '';
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function parseGroupedDotNumber(formatted: string): number {
  const digits = normalizeDigitsToAscii(formatted);
  if (!digits) return 0;
  const value = Number(digits);
  return Number.isFinite(value) ? value : 0;
}

function formatCompactDecimal(value: number): { text: string; isExact: boolean } {
  const rounded = Number(value.toFixed(3));
  const isExact = Math.abs(value - rounded) < 1e-9;
  const text = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
    useGrouping: false,
  }).format(rounded);
  return { text, isExact };
}

export function formatPriceMagnitudeSummary(
  amount: number,
  locale: Locale = 'ar'
): string | null {
  if (!Number.isFinite(amount) || amount <= 0) return null;

  if (amount >= 1_000_000_000) {
    const { text, isExact } = formatCompactDecimal(amount / 1_000_000_000);
    const prefix = isExact ? '' : '≈ ';
    if (locale === 'ar') {
      if (amount === 1_000_000_000) return 'مليار جنيه';
      const whole = amount / 1_000_000_000;
      if (Number.isInteger(whole) && whole >= 3 && whole <= 10) {
        return `${whole} مليارات جنيه`;
      }
      return `${prefix}${text} مليار جنيه`;
    }
    return `${prefix}${text} billion EGP`;
  }

  if (amount >= 1_000_000) {
    const { text, isExact } = formatCompactDecimal(amount / 1_000_000);
    const prefix = isExact ? '' : '≈ ';
    if (locale === 'ar') {
      if (amount === 1_000_000) return 'مليون جنيه';
      const whole = amount / 1_000_000;
      if (Number.isInteger(whole) && whole >= 3 && whole <= 10) {
        return `${whole} ملايين جنيه`;
      }
      return `${prefix}${text} مليون جنيه`;
    }
    return `${prefix}${text} million EGP`;
  }

  if (amount >= 1_000) {
    const { text, isExact } = formatCompactDecimal(amount / 1_000);
    const prefix = isExact ? '' : '≈ ';
    if (locale === 'ar') {
      if (amount === 1_000) return 'ألف جنيه';
      const whole = amount / 1_000;
      if (Number.isInteger(whole) && whole >= 3 && whole <= 10) {
        return `${whole} آلاف جنيه`;
      }
      return `${prefix}${text} ألف جنيه`;
    }
    return `${prefix}${text} thousand EGP`;
  }

  const wholeText = Math.round(amount).toString();
  return locale === 'ar' ? `${wholeText} جنيه مصري` : `${wholeText} EGP`;
}

