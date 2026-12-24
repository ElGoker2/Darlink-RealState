import type { Locale } from '../contexts/AppPreferencesContext';
import type { PaymentTerms, PropertyRecord } from '../types/database';
import { PAYMENT_TERMS_LABELS_I18N } from './i18n';

export type PropertyOfferType = 'sale' | 'rent';
export type RentPeriod = 'monthly' | 'quarterly' | 'yearly';

export const ACTIVE_PAYMENT_TERMS = [
  'cash',
  'installments',
  'cash_or_installments',
] as const satisfies ReadonlyArray<PaymentTerms>;

const OFFER_META_LINE_RE = /^(?:نوع العرض|Offer type)\s*:\s*.*$/gim;
const RENT_PERIOD_META_LINE_RE = /^(?:دورية الإيجار|Rent term)\s*:\s*.*$/gim;

const RENT_KEYWORD_RE =
  /\b(rent|rental|lease|for rent|monthly rent|yearly rent)\b|إيجار|ايجار|للإيجار|للايجار|شهري|سنوي/i;

export const OFFER_TYPE_LABELS: Record<Locale, Record<PropertyOfferType, string>> = {
  ar: {
    sale: 'بيع',
    rent: 'إيجار',
  },
  en: {
    sale: 'Sale',
    rent: 'Rent',
  },
};

export const RENT_PERIOD_LABELS: Record<Locale, Record<RentPeriod, string>> = {
  ar: {
    monthly: 'إيجار شهري',
    quarterly: 'إيجار ربع سنوي',
    yearly: 'إيجار سنوي',
  },
  en: {
    monthly: 'Monthly Rent',
    quarterly: 'Quarterly Rent',
    yearly: 'Yearly Rent',
  },
};

export const RENT_PERIOD_SHORT_LABELS: Record<Locale, Record<RentPeriod, string>> = {
  ar: {
    monthly: 'شهرياً',
    quarterly: 'ربع سنوي',
    yearly: 'سنوياً',
  },
  en: {
    monthly: '/ mo',
    quarterly: '/ qtr',
    yearly: '/ yr',
  },
};

export function normalizePaymentTerms(rawPaymentTerms: unknown): PaymentTerms {
  if (rawPaymentTerms === 'installments') return 'installments';
  if (
    rawPaymentTerms === 'cash_or_installments' ||
    rawPaymentTerms === 'mortgage'
  ) {
    return 'cash_or_installments';
  }
  return 'cash';
}

export function parseOfferTypeFromRaw(
  rawOfferType: unknown,
  title?: string | null,
  description?: string | null
): PropertyOfferType {
  if (rawOfferType === 'rent') {
    return 'rent';
  }
  if (rawOfferType === 'sale' || rawOfferType === 'both') {
    return 'sale';
  }

  const desc = description ?? '';
  if (/(?:نوع العرض|Offer type)\s*:\s*(?:بيع وإيجار|بيع وايجار|Sale & Rent|both)/i.test(desc)) {
    return 'sale';
  }
  if (/(?:نوع العرض|Offer type)\s*:\s*(?:بيع|للبيع|For Sale|Sale|sale)/i.test(desc)) {
    return 'sale';
  }
  if (/(?:نوع العرض|Offer type)\s*:\s*(?:إيجار|ايجار|للإيجار|للايجار|For Rent|Rent|rent)/i.test(desc)) {
    return 'rent';
  }

  const hay = `${title ?? ''} ${desc}`;
  if (RENT_KEYWORD_RE.test(hay)) return 'rent';
  return 'sale';
}

export function parseRentPeriodFromRaw(
  rawPeriod: unknown,
  description?: string | null
): RentPeriod {
  if (rawPeriod === 'monthly' || rawPeriod === 'quarterly' || rawPeriod === 'yearly') {
    return rawPeriod;
  }

  const desc = description ?? '';
  if (/(?:دورية الإيجار|Rent term)\s*:\s*(?:سنوي|سنوياً|Yearly|yearly)/i.test(desc)) {
    return 'yearly';
  }
  if (/(?:دورية الإيجار|Rent term)\s*:\s*(?:ربع سنوي|Quarterly|quarterly)/i.test(desc)) {
    return 'quarterly';
  }
  if (/(?:دورية الإيجار|Rent term)\s*:\s*(?:شهري|شهرياً|Monthly|monthly)/i.test(desc)) {
    return 'monthly';
  }

  if (/سنوي|annual|yearly/i.test(desc)) return 'yearly';
  if (/ربع سنوي|quarterly/i.test(desc)) return 'quarterly';
  return 'monthly';
}

export function resolvePropertyOfferType(
  item: Pick<PropertyRecord, 'offer_type' | 'title' | 'description'>
): PropertyOfferType {
  return parseOfferTypeFromRaw(item.offer_type, item.title, item.description);
}

export function resolveRentPeriod(
  item: Pick<PropertyRecord, 'rent_period' | 'description'>
): RentPeriod {
  return parseRentPeriodFromRaw(item.rent_period, item.description);
}

export function matchesOfferFilter(
  item: Pick<PropertyRecord, 'offer_type' | 'title' | 'description'>,
  filter: 'all' | 'sale' | 'rent'
): boolean {
  if (filter === 'all') return true;
  return resolvePropertyOfferType(item) === filter;
}

export function stripOfferMetadataLines(description: string | null | undefined): string {
  if (!description) return '';
  return description
    .replace(OFFER_META_LINE_RE, '')
    .replace(RENT_PERIOD_META_LINE_RE, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function composeListingDescription(params: {
  description: string;
  offerType: PropertyOfferType;
  rentPeriod?: RentPeriod;
  locale: Locale;
}): string {
  const clean = stripOfferMetadataLines(params.description);
  const metaLines: string[] = [
    params.locale === 'ar'
      ? `نوع العرض: ${OFFER_TYPE_LABELS.ar[params.offerType]}`
      : `Offer type: ${OFFER_TYPE_LABELS.en[params.offerType]}`,
  ];

  if (params.offerType === 'rent') {
    const period: RentPeriod = params.rentPeriod ?? 'monthly';
    const label =
      params.locale === 'ar'
        ? period === 'yearly'
          ? 'سنوي'
          : period === 'quarterly'
            ? 'ربع سنوي'
            : 'شهري'
        : period === 'yearly'
          ? 'Yearly'
          : period === 'quarterly'
            ? 'Quarterly'
            : 'Monthly';
    metaLines.push(
      params.locale === 'ar' ? `دورية الإيجار: ${label}` : `Rent term: ${label}`
    );
  }

  return clean ? `${clean}\n\n${metaLines.join('\n')}` : metaLines.join('\n');
}

export function getPaymentOrRentLabel(
  item: Pick<PropertyRecord, 'offer_type' | 'rent_period' | 'payment_terms' | 'title' | 'description'>,
  locale: Locale
): string {
  const offer = resolvePropertyOfferType(item);
  if (offer === 'rent') {
    return RENT_PERIOD_LABELS[locale][resolveRentPeriod(item)];
  }
  const normalizedPayment = normalizePaymentTerms(item.payment_terms);
  return (
    PAYMENT_TERMS_LABELS_I18N[locale][normalizedPayment] ??
    item.payment_terms
  );
}
