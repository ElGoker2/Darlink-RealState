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
