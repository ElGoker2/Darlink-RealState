import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  AlertTriangle,
  Building2,
  FileCheck2,
  Flag,
  ImagePlus,
  LifeBuoy,
  Maximize2,
  MessageSquare,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  FinishingStatus,
  Orientation,
  PaymentTerms,
  Profile,
  PropertyImage,
  PropertyRecord,
  PropertyType,
} from '../../types/database';
import { usePreferences } from '../../contexts/AppPreferencesContext';
import {
  FINISHING_LABELS_I18N,
  getDict,
  ORIENTATION_LABELS_I18N,
  PAYMENT_TERMS_LABELS_I18N,
  PROPERTY_STATUS_LABELS_I18N,
  PROPERTY_TYPE_LABELS_I18N,
} from '../../lib/i18n';
import {
  formatCurrencyEGP,
  formatDateTimeLocalized,
  formatGroupedDots,
  formatPriceMagnitudeSummary,
  normalizeDigitsToAscii,
  parseGroupedDotNumber,
} from '../../lib/formatters';
import { formatAppError } from '../../lib/normalizers';
import {
  ACTIVE_PAYMENT_TERMS,
  getPaymentOrRentLabel,
  OFFER_TYPE_LABELS,
  RENT_PERIOD_SHORT_LABELS,
  resolvePropertyOfferType,
  resolveRentPeriod,
  type PropertyOfferType,
  type RentPeriod,
} from '../../lib/offerTerms';
import {
  fetchMyPrivateDetails,
  fetchMySubmittedProperties,
  resolveMediatorRecipientId,
  saveMyPrivateDetails,
  startOrGetConversation,
  submitPropertyWithImages,
  validatePropertyMediaFiles,
} from '../../services/userPortalService';
import type { ConversationRecord } from '../../types/database';
import { ImageLightboxModal } from '../ImageLightboxModal';
import { supabase } from '../../lib/supabase';

interface SellerPortalViewProps {
  profile: Profile | null;
  isConfigured: boolean;
  onProfileUpdated?: (patch: Partial<Profile>) => void;
  onSwitchToSellerRole?: () => Promise<void>;
  onStartConversationSuccess?: (conversation: ConversationRecord) => void;
  onOpenSupportTicket?: (property: PropertyRecord) => void;
  onRequireAuth: () => void;
  onError: (msg: string) => void;
  onSuccess: (msg: string) => void;
}

const ORIENTATIONS: Orientation[] = [
  'بحري',
  'قبلي',
  'شرقي',
  'غربي',
  'ناصية / متعدد',
  'بحري شرقي',
  'بحري غربي',
  'قبلي شرقي',
  'قبلي غربي',
];

const MAX_PRICE_DIGITS = 15;

function countDigitsBeforeIndex(value: string, index: number): number {
  let count = 0;
  for (let i = 0; i < Math.min(index, value.length); i++) {
    if (/\d|[٠-٩۰-۹]/.test(value[i])) count++;
  }
  return count;
}

function getCaretIndexForDigitCount(formatted: string, digitCount: number): number {
  if (digitCount <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < formatted.length; i++) {
    if (/\d/.test(formatted[i])) {
      seen++;
      if (seen === digitCount) return i + 1;
    }
  }
  return formatted.length;
}

export function SellerPortalView({
  profile,
  isConfigured,
  onProfileUpdated,
  onSwitchToSellerRole,
  onStartConversationSuccess,
  onOpenSupportTicket,
  onRequireAuth,
  onError,
  onSuccess,
}: SellerPortalViewProps) {
  const { locale, isRtl } = usePreferences();
  const t = getDict(locale);

  const [subTab, setSubTab] = useState<'submit' | 'listings'>('submit');
  const [myListings, setMyListings] = useState<PropertyRecord[]>([]);
  const [loadingListings, setLoadingListings] = useState(false);

  // Private details (kept synced from profile when available; no National ID input on listing form)
  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [nationalId, setNationalId] = useState('');
  const [phone, setPhone] = useState('');

  // Listing fields (top Payment Options control is the single source of truth)
  const [offerType, setOfferType] = useState<PropertyOfferType>('sale');
  const [rentPeriod, setRentPeriod] = useState<RentPeriod>('monthly');
  const [title, setTitle] = useState('');
  const [propertyType, setPropertyType] = useState<PropertyType>('apartment');
  const [price, setPrice] = useState('');
  const priceInputRef = useRef<HTMLInputElement | null>(null);
  const pendingCaretDigitCountRef = useRef<number | null>(null);
  const [paymentTerms, setPaymentTerms] = useState<PaymentTerms>('cash');
  const [areaSqm, setAreaSqm] = useState('');
  const [rooms, setRooms] = useState('3');
  const [roomsCustom, setRoomsCustom] = useState('');
  const [isOtherRooms, setIsOtherRooms] = useState(false);
  const [bathrooms, setBathrooms] = useState('2');
  const [floorNumber, setFloorNumber] = useState('1');
  const [finishingStatus, setFinishingStatus] =
    useState<FinishingStatus>('super_lux');
  const [orientation, setOrientation] = useState<Orientation>('بحري');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [fullAddress, setFullAddress] = useState('');
  const [description, setDescription] = useState('');

  // Multi-image upload & property verification / deed documents (hidden for For Rent)
  const [files, setFiles] = useState<File[]>([]);
  const [flaggedIndexes, setFlaggedIndexes] = useState<Set<number>>(new Set());
  const [previews, setPreviews] = useState<string[]>([]);
  const [deedFiles, setDeedFiles] = useState<File[]>([]);
  const [confirmedNoPhone, setConfirmedNoPhone] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [switchingRole, setSwitchingRole] = useState(false);
  const [startingChatId, setStartingChatId] = useState<string | null>(null);
  const [lightboxState, setLightboxState] = useState<{
    images: PropertyImage[];
    activeIndex: number;
    title: string;
  } | null>(null);

  const isBanned = Boolean(profile?.is_banned);
  const isBuyerOnly = profile?.role === 'buyer';
  const isRentOnly = offerType === 'rent';

  useEffect(() => {
    const urls = files.map((file) => URL.createObjectURL(file));
    setPreviews(urls);
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [files]);

  useEffect(() => {
    setFullName(profile?.full_name ?? '');
  }, [profile?.full_name]);

  useEffect(() => {
    if (!profile?.id || !isConfigured) {
      setMyListings([]);
      setNationalId('');
      setPhone('');
      setFullName('');
      setOfferType('sale');
      setRentPeriod('monthly');
      setTitle('');
      setPropertyType('apartment');
      setPrice('');
      setPaymentTerms('cash');
      setAreaSqm('');
      setRooms('3');
      setBathrooms('2');
      setFloorNumber('1');
      setFinishingStatus('super_lux');
      setOrientation('بحري');
      setCity('');
      setDistrict('');
      setFullAddress('');
      setDescription('');
      setFiles([]);
      setFlaggedIndexes(new Set());
      setDeedFiles([]);
      setConfirmedNoPhone(false);
      setLightboxState(null);
      setSubTab('submit');
      setLoadingListings(false);
      return;
    }
    let cancelled = false;

    fetchMyPrivateDetails(profile.id)
      .then((details) => {
        if (cancelled || !details) return;
        setNationalId(details.national_id ?? '');
        setPhone(details.phone ?? '');
        if (details.full_name) {
          setFullName(details.full_name);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          console.error('[seller] failed to load private details', err);
        }
      });

    setLoadingListings(true);
    fetchMySubmittedProperties(profile.id)
      .then((rows) => {
        if (!cancelled) setMyListings(rows);
      })
      .catch((err) => {
        if (!cancelled) {
          console.error('[seller] failed to load listings', err);
          onError(formatAppError(err, 'Failed to load listings'));
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingListings(false);
      });

    const client = supabase;
    let refreshTimer: number | null = null;
    const scheduleListingsRefresh = () => {
      if (refreshTimer !== null) {
        window.clearTimeout(refreshTimer);
      }
      refreshTimer = window.setTimeout(() => {
        refreshTimer = null;
        fetchMySubmittedProperties(profile.id)
          .then((rows) => {
            if (!cancelled) setMyListings(rows);
          })
          .catch(() => undefined);
      }, 220);
    };

    const channel = client
      ? client
          .channel(`seller-own-properties-${profile.id}`)
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'properties',
              filter: `owner_id=eq.${profile.id}`,
            },
            (payload) => {
              if (payload.eventType === 'DELETE') {
                const deletedId = (payload.old as { id?: string } | null)?.id;
                if (deletedId) {
                  setMyListings((prev) =>
                    prev.filter((item) => item.id !== deletedId)
                  );
                }
              }
              scheduleListingsRefresh();
            }
          )
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'property_images',
            },
            () => {
              scheduleListingsRefresh();
            }
          )
          .subscribe()
      : null;

    return () => {
      cancelled = true;
      if (refreshTimer !== null) {
        window.clearTimeout(refreshTimer);
      }
      if (client && channel) {
        void client.removeChannel(channel);
      }
    };
  }, [profile?.id, isConfigured, onError]);

  const handleOfferTypeChange = (next: PropertyOfferType) => {
    setOfferType(next);
    if (next === 'rent') {
      // Rentals do not require ownership deed docs or mortgage/installments
      setDeedFiles([]);
      setPaymentTerms('cash');
    }
  };

  const handleDeedPick = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (picked.length === 0) return;
    const validationErr = validatePropertyMediaFiles(picked, locale, true);
    if (validationErr) {
      onError(validationErr);
      return;
    }
    setDeedFiles((prev) => [...prev, ...picked]);
  };

  const handleRemoveDeed = (index: number) => {
    setDeedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleCancelForm = () => {
    setOfferType('sale');
    setRentPeriod('monthly');
    setTitle('');
    setPropertyType('apartment');
    setPrice('');
    setPaymentTerms('cash');
    setAreaSqm('');
    setRooms('3');
    setRoomsCustom('');
    setIsOtherRooms(false);
    setBathrooms('2');
    setFloorNumber('1');
    setFinishingStatus('super_lux');
    setOrientation('بحري');
    setCity('');
    setDistrict('');
    setFullAddress('');
    setDescription('');
    setFiles([]);
    setFlaggedIndexes(new Set());
    setDeedFiles([]);
    setConfirmedNoPhone(false);
  };

  const handleFilePick = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (picked.length === 0) return;
    const validationErr = validatePropertyMediaFiles(picked, locale, false);
    if (validationErr) {
      onError(validationErr);
      return;
    }
    setFiles((prev) => [...prev, ...picked]);
  };

  const handleRemoveFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
    setFlaggedIndexes((prev) => {
      const next = new Set<number>();
      prev.forEach((idx) => {
        if (idx < index) next.add(idx);
        else if (idx > index) next.add(idx - 1);
      });
      return next;
    });
  };

  const handleToggleFlagIndex = (index: number) => {
    setFlaggedIndexes((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  const formattedPrice = formatGroupedDots(price);
  const numericPriceValue = parseGroupedDotNumber(price);
  const priceMagnitudeSummary = formatPriceMagnitudeSummary(
    numericPriceValue,
    locale
  );

  useLayoutEffect(() => {
    const input = priceInputRef.current;
    const targetDigits = pendingCaretDigitCountRef.current;
    if (!input || targetDigits === null) return;
    pendingCaretDigitCountRef.current = null;
    if (document.activeElement !== input) return;
    const pos = getCaretIndexForDigitCount(formattedPrice, targetDigits);
    input.setSelectionRange(pos, pos);
  }, [formattedPrice]);

  const handlePriceChange = (e: ChangeEvent<HTMLInputElement>) => {
    const rawValue = e.target.value;
    const selectionStart = e.target.selectionStart ?? rawValue.length;
    const rawDigitsBefore = countDigitsBeforeIndex(rawValue, selectionStart);
    const cleanedDigits = normalizeDigitsToAscii(rawValue).slice(
      0,
      MAX_PRICE_DIGITS
    );
    const strippedDigits = cleanedDigits.replace(/^0+(?=\d)/, '');
    const leadingZerosRemoved = cleanedDigits.length - strippedDigits.length;
    const nextCaretDigits = Math.max(
      0,
      Math.min(rawDigitsBefore - leadingZerosRemoved, strippedDigits.length)
    );

    if (strippedDigits === price) {
      const input = priceInputRef.current;
      if (input && document.activeElement === input) {
        const pos = getCaretIndexForDigitCount(formattedPrice, nextCaretDigits);
        input.setSelectionRange(pos, pos);
      }
      return;
    }

    pendingCaretDigitCountRef.current = nextCaretDigits;
    setPrice(strippedDigits);
  };

  const handlePriceKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const start = input.selectionStart;
    const end = input.selectionEnd;
    if (start === null || end === null || start !== end) return;

    const currentValue = input.value;
    if (e.key === 'Backspace' && start > 0 && currentValue[start - 1] === '.') {
      e.preventDefault();
      const digitsBefore = countDigitsBeforeIndex(currentValue, start);
      if (digitsBefore <= 0) return;
      const nextDigits = (
        price.slice(0, digitsBefore - 1) + price.slice(digitsBefore)
      ).replace(/^0+(?=\d)/, '');
      const nextCaret = Math.max(
        0,
        Math.min(digitsBefore - 1, nextDigits.length)
      );
      pendingCaretDigitCountRef.current = nextCaret;
      setPrice(nextDigits);
    } else if (
      e.key === 'Delete' &&
      start < currentValue.length &&
      currentValue[start] === '.'
    ) {
      e.preventDefault();
      const digitsBefore = countDigitsBeforeIndex(currentValue, start);
      if (digitsBefore >= price.length) return;
      const nextDigits = (
        price.slice(0, digitsBefore) + price.slice(digitsBefore + 1)
      ).replace(/^0+(?=\d)/, '');
      const nextCaret = Math.max(0, Math.min(digitsBefore, nextDigits.length));
      pendingCaretDigitCountRef.current = nextCaret;
      setPrice(nextDigits);
    }
  };

  const handleSubmitProperty = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile) {
      onRequireAuth();
      return;
    }
    if (isBanned) {
      onError(t.common.bannedBanner);
      return;
    }
    if (!confirmedNoPhone) {
      onError(t.seller.confirmNoPhoneUpload);
      return;
    }

    const numericPrice = parseGroupedDotNumber(price);
    const numericArea = Number(areaSqm);
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      onError(
        locale === 'ar'
          ? 'يرجى إدخال سعر صحيح أكبر من صفر.'
          : 'Please enter a valid price greater than zero.'
      );
      return;
    }
    if (!Number.isFinite(numericArea) || numericArea <= 0) {
      onError(
        locale === 'ar'
          ? 'يرجى إدخال مساحة صحيحة أكبر من صفر.'
          : 'Please enter a valid area greater than zero.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const trimmedNationalId = (nationalId ?? '').trim();
      const trimmedPhone = (phone ?? '').trim();
      const trimmedFullName = (fullName ?? '').trim();

      if (trimmedNationalId.length >= 8 && trimmedPhone.length >= 8) {
        await saveMyPrivateDetails({
          userId: profile.id,
          fullName: trimmedFullName,
          nationalId: trimmedNationalId,
          phone: trimmedPhone,
        });
        if (trimmedFullName && trimmedFullName !== profile.full_name) {
          onProfileUpdated?.({ full_name: trimmedFullName });
        }
      }

      // Single source of truth: top offer type & payment/rent selector
      const effectivePaymentTerms: PaymentTerms = isRentOnly ? 'cash' : paymentTerms;

      const effectiveRooms = isOtherRooms ? Number(roomsCustom) : Number(rooms);
      if (!Number.isFinite(effectiveRooms) || effectiveRooms < 0) {
        onError(
          locale === 'ar'
            ? 'يرجى إدخال عدد غرف صحيح.'
            : 'Please enter a valid number of rooms.'
        );
        return;
      }

      await submitPropertyWithImages({
        ownerId: profile.id,
        title,
        description,
        propertyType,
        offerType,
        rentPeriod: isRentOnly ? rentPeriod : undefined,
        price: numericPrice,
        paymentTerms: effectivePaymentTerms,
        areaSqm: numericArea,
        rooms: effectiveRooms,
        bathrooms: Number(bathrooms) || 0,
        floorNumber: Number(floorNumber) || 0,
        finishingStatus,
        city,
        district,
        fullAddress,
        orientation,
        files,
        deedFiles: isRentOnly ? [] : deedFiles,
        flaggedFileIndexes: flaggedIndexes,
        locale,
      });

      onSuccess(t.seller.submitSuccess);
      handleCancelForm();

      const updated = await fetchMySubmittedProperties(profile.id);
      setMyListings(updated);
      setSubTab('listings');
    } catch (err) {
      console.error('[seller] submit property failed:', err);
      onError(formatAppError(err, 'Failed to submit listing'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleContactAdminForListing = async (property: PropertyRecord) => {
    if (!profile) {
      onRequireAuth();
      return;
    }
    if (profile.is_banned) {
      onError(t.common.bannedBanner);
      return;
    }
    if (property.status !== 'approved') {
      onOpenSupportTicket?.(property);
      return;
    }
    setStartingChatId(property.id);
    try {
      const mediatorId = await resolveMediatorRecipientId({
        currentUserId: profile.id,
        propertyBrokerId: property.broker_id,
        propertyOwnerId: property.owner_id,
      });
      if (!mediatorId || mediatorId === profile.id) {
        onOpenSupportTicket?.(property);
        return;
      }
      const conv = await startOrGetConversation({
        buyerId: profile.id,
        propertyId: property.id,
        counterpartyId: mediatorId,
        counterpartyType: 'owner',
      });
      onStartConversationSuccess?.(conv);
    } catch (err) {
      console.error('[seller] failed to contact admin about listing:', err);
      onError(formatAppError(err, 'Failed to open chat with Admin.'));
    } finally {
      setStartingChatId(null);
    }
  };

  if (isBuyerOnly) {
    return (
      <div className="glass-panel flex flex-col items-center justify-center px-6 py-16 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--color-surface-tint)] text-[#1D56A3] dark:text-[#93C5FD]">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <h3 className="mt-4 font-display text-base font-bold text-[#0F2D5C] dark:text-white">
          {t.seller.restrictedTitle}
        </h3>
        <p className="mt-1.5 max-w-md text-sm text-[#3A5780] dark:text-slate-400">
          {t.seller.restrictedDesc}
        </p>
        {onSwitchToSellerRole && (
          <button
            type="button"
            disabled={switchingRole || isBanned}
            onClick={() => {
              setSwitchingRole(true);
              void onSwitchToSellerRole().finally(() => setSwitchingRole(false));
            }}
            className="glass-btn-primary mt-6 px-6 py-2.5 text-xs"
          >
            <Building2 className="h-4 w-4" />
            <span>
              {switchingRole ? t.common.saving : t.seller.switchToSellerBtn}
            </span>
          </button>
        )}
      </div>
    );
  }

  const formHeading =
    offerType === 'rent'
      ? t.seller.propertySectionTitleRent
      : t.seller.propertySectionTitle;

  const formSubtitle = isRentOnly
    ? t.seller.propertySectionSubtitleRent
    : t.seller.propertySectionSubtitleSale;

  const priceFieldLabel = isRentOnly
    ? rentPeriod === 'yearly'
      ? t.seller.rentPriceYearlyLabel
      : rentPeriod === 'quarterly'
        ? t.seller.rentPriceQuarterlyLabel
        : t.seller.rentPriceMonthlyLabel
    : t.seller.priceLabel;

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="glass-subtle inline-flex items-center gap-1 p-1">
          <button
            type="button"
            onClick={() => setSubTab('submit')}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition-all whitespace-nowrap ${
              subTab === 'submit'
                ? 'nav-pill-active'
                : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
            }`}
          >
            {t.seller.subtabSubmit}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('listings')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-all whitespace-nowrap ${
              subTab === 'listings'
                ? 'nav-pill-active'
                : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
            }`}
          >
            <span>{t.seller.subtabMyListings}</span>
            <span className="font-mono text-[11px] opacity-80">
              {myListings.length}
            </span>
          </button>
        </div>

        {!profile && isConfigured && (
          <button
            type="button"
            onClick={onRequireAuth}
            className="glass-btn-primary text-xs"
          >
            {t.common.signIn}
          </button>
        )}
      </div>

      {subTab === 'submit' ? (
        <section className="listing-form-surface darlink-enter space-y-8 p-6 sm:p-8 lg:p-10">
          {/* Clean Header (NO background image in Light or Dark Mode; Navy & Royal Blue palette in Light Mode) */}
          <div className="flex flex-wrap items-center justify-between gap-5 pb-1">
            <div className="flex items-center gap-4">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#DCE7F5] bg-[#EBF2FA] text-[#1D56A3] dark:border-[#DCE7F5]/30 dark:bg-[#152E52] dark:text-[#93C5FD]">
                <Building2 className="h-5.5 w-5.5" />
              </span>
              <div className="space-y-1">
                <h3 className="font-display text-lg font-bold text-[#0F2D5C] dark:text-white sm:text-xl lg:text-2xl">
                  {formHeading}
                </h3>
                <p className="text-xs leading-relaxed text-[#3A5780] dark:text-[#EBF2FA]/80">
                  {formSubtitle}
                </p>
              </div>
            </div>
            <span className="listing-form-badge">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#1D56A3] dark:text-[#93C5FD]" />
              <span>{t.seller.reviewBadge}</span>
            </span>
          </div>

          {/* Property Listing Form — Single Source of Truth for Offer Type & Payment Options */}
          <form onSubmit={handleSubmitProperty} className="space-y-8">
            {/* Top Offer Type & Payment / Rent Options Row */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-7">
              <div className="listing-form-subcard flex flex-col justify-center space-y-3.5 p-5 sm:p-6">
                <span className="listing-form-label">{t.seller.offerTypeLabel}</span>
                <div
                  className="listing-form-pill-group w-full sm:w-fit"
                  role="radiogroup"
                  aria-label={t.seller.offerTypeLabel}
                >
                  {(
                    [
                      { id: 'sale', label: t.seller.offerSale },
                      { id: 'rent', label: t.seller.offerRent },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={offerType === opt.id}
                      onClick={() => handleOfferTypeChange(opt.id)}
                      className={
                        offerType === opt.id
                          ? 'listing-form-pill-active'
                          : 'listing-form-pill'
                      }
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="listing-form-subcard flex flex-col justify-center space-y-3.5 p-5 sm:p-6">
                <span className="listing-form-label">
                  {isRentOnly ? t.seller.rentPeriodLabel : t.seller.paymentLabel}
                </span>

                {isRentOnly ? (
                  <div
                    className="listing-form-pill-group w-full sm:w-fit"
                    role="radiogroup"
                    aria-label={t.seller.rentPeriodLabel}
                  >
                    {(
                      [
                        { id: 'monthly', label: t.seller.rentMonthly },
                        { id: 'quarterly', label: t.seller.rentQuarterly },
                        { id: 'yearly', label: t.seller.rentYearly },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={rentPeriod === opt.id}
                        onClick={() => setRentPeriod(opt.id)}
                        className={
                          rentPeriod === opt.id
                            ? 'listing-form-pill-active'
                            : 'listing-form-pill'
                        }
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div
                    className="listing-form-pill-group w-full sm:w-fit"
                    role="radiogroup"
                    aria-label={t.seller.paymentLabel}
                  >
                    {ACTIVE_PAYMENT_TERMS.map((term) => (
                      <button
                        key={term}
                        type="button"
                        role="radio"
                        aria-checked={paymentTerms === term}
                        onClick={() => setPaymentTerms(term)}
                        className={
                          paymentTerms === term
                            ? 'listing-form-pill-active'
                            : 'listing-form-pill'
                        }
                      >
                        {PAYMENT_TERMS_LABELS_I18N[locale][term]}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Core Property Specifications (NO duplicate payment dropdown here) */}
            <div className="listing-form-subcard grid grid-cols-1 gap-5 p-5 sm:grid-cols-2 sm:p-7 lg:grid-cols-3">
              <div className="space-y-1.5 sm:col-span-2 lg:col-span-2">
                <label className="listing-form-label">
                  {t.seller.titleLabel}
                </label>
                <input
                  type="text"
                  required
                  minLength={5}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    isRentOnly
                      ? t.seller.titlePlaceholderRent
                      : t.seller.titlePlaceholder
                  }
                  className="listing-form-input"
                />
              </div>

              <div className="space-y-1.5">
                <label className="listing-form-label">
                  {t.seller.typeLabel}
                </label>
                <select
                  value={propertyType}
                  onChange={(e) => setPropertyType(e.target.value as PropertyType)}
                  className="listing-form-input"
                >
                  {(Object.keys(PROPERTY_TYPE_LABELS_I18N[locale]) as PropertyType[]).map(
                    (type) => (
                      <option key={type} value={type}>
                        {PROPERTY_TYPE_LABELS_I18N[locale][type]}
                      </option>
                    )
                  )}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="listing-form-label">
                  {priceFieldLabel}
                </label>
                <input
                  ref={priceInputRef}
                  type="text"
                  inputMode="numeric"
                  required
                  dir="ltr"
                  autoComplete="off"
                  value={formattedPrice}
                  onChange={handlePriceChange}
                  onKeyDown={handlePriceKeyDown}
                  placeholder={locale === 'ar' ? 'مثال: 1.500.000' : 'e.g. 1.500.000'}
                  aria-describedby="seller-price-summary"
                  className={`listing-form-input font-mono tabular-nums ${
                    isRtl ? 'text-right' : 'text-left'
                  }`}
                />
                <div
                  id="seller-price-summary"
                  aria-live="polite"
                  className="min-h-[1.25rem] px-1 text-xs leading-5"
                >
                  {priceMagnitudeSummary ? (
                    <p className="font-medium text-[#0F2D5C] dark:text-[#93C5FD]">
                      <span className="text-[#4A658A] dark:text-slate-400">
                        {locale === 'ar' ? 'القيمة: ' : 'Value: '}
                      </span>
                      <span className="tabular-nums font-semibold">
                        {priceMagnitudeSummary}
                      </span>
                    </p>
                  ) : (
                    <p className="text-[#647B99] dark:text-slate-400">
                      {locale === 'ar'
                        ? 'يُنسّق تلقائياً بنقاط (مثال: 250.000 أو 1.500.000)'
                        : 'Auto-formatted with dots (e.g. 250.000 or 1.500.000)'}
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="listing-form-label">
                  {t.seller.areaLabel}
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  value={areaSqm}
                  onChange={(e) => setAreaSqm(e.target.value)}
                  className="listing-form-input font-mono tabular-nums"
                />
              </div>

              <div className="space-y-2 sm:col-span-2 lg:col-span-1">
                <label className="listing-form-label">
                  {t.seller.roomsLabel}
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {['1', '2', '3', '4', '5'].map((num) => {
                    const active = !isOtherRooms && rooms === num;
                    return (
                      <button
                        key={num}
                        type="button"
                        onClick={() => {
                          setIsOtherRooms(false);
                          setRooms(num);
                        }}
                        className={`rounded-xl px-3.5 py-2.5 text-xs font-semibold transition-all ${
                          active
                            ? 'bg-[#0F2D5C] text-white shadow-md dark:bg-white dark:text-[#0A192F]'
                            : 'bg-white/80 border border-[#DCE7F5] text-[#0F2D5C] hover:bg-[#EBF2FA] dark:bg-[#0A192F]/60 dark:border-[#2A4E7E] dark:text-[#EBF2FA]'
                        }`}
                      >
                        {num}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      setIsOtherRooms(true);
                      if (!roomsCustom) setRoomsCustom('6');
                    }}
                    className={`rounded-xl px-3.5 py-2.5 text-xs font-semibold transition-all ${
                      isOtherRooms
                        ? 'bg-[#0F2D5C] text-white shadow-md dark:bg-white dark:text-[#0A192F]'
                        : 'bg-white/80 border border-[#DCE7F5] text-[#0F2D5C] hover:bg-[#EBF2FA] dark:bg-[#0A192F]/60 dark:border-[#2A4E7E] dark:text-[#EBF2FA]'
                    }`}
                  >
                    {locale === 'ar' ? 'أخرى' : 'Other'}
                  </button>
                </div>
                {isOtherRooms && (
                  <div className="mt-2.5">
                    <input
                      type="number"
                      required
                      min={0}
                      value={roomsCustom}
                      onChange={(e) => setRoomsCustom(e.target.value)}
                      placeholder={locale === 'ar' ? 'أدخل عدد الغرف المخصص...' : 'Enter custom rooms...'}
                      className="listing-form-input font-mono tabular-nums"
                    />
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="listing-form-label">
                  {t.seller.bathroomsLabel}
                </label>
                <input
                  type="number"
                  min={0}
                  value={bathrooms}
                  onChange={(e) => setBathrooms(e.target.value)}
                  className="listing-form-input font-mono tabular-nums"
                />
              </div>

              <div className="space-y-1.5">
                <label className="listing-form-label">
                  {t.seller.floorLabel}
                </label>
                <input
                  type="number"
                  value={floorNumber}
                  onChange={(e) => setFloorNumber(e.target.value)}
                  className="listing-form-input font-mono tabular-nums"
                />
              </div>

              <div className="space-y-1.5">
                <label className="listing-form-label">
                  {t.seller.finishingLabel}
                </label>
                <select
                  value={finishingStatus}
                  onChange={(e) =>
                    setFinishingStatus(e.target.value as FinishingStatus)
                  }
                  className="listing-form-input"
                >
                  {(Object.keys(FINISHING_LABELS_I18N[locale]) as FinishingStatus[]).map(
                    (f) => (
                      <option key={f} value={f}>
                        {FINISHING_LABELS_I18N[locale][f]}
                      </option>
                    )
                  )}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="listing-form-label">
                  {t.seller.orientationLabel}
                </label>
                <select
                  value={orientation}
                  onChange={(e) => setOrientation(e.target.value as Orientation)}
                  className="listing-form-input"
                >
                  {ORIENTATIONS.map((ori) => (
                    <option key={ori} value={ori}>
                      {ORIENTATION_LABELS_I18N[locale][ori]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="listing-form-label">
                  {t.seller.cityLabel}
                </label>
                <input
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="listing-form-input"
                />
              </div>

              <div className="space-y-1.5">
                <label className="listing-form-label">
                  {t.seller.districtLabel}
                </label>
                <input
                  type="text"
                  required
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  className="listing-form-input"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
                <label className="listing-form-label">
                  {t.seller.addressLabel}
                </label>
                <input
                  type="text"
                  required
                  value={fullAddress}
                  onChange={(e) => setFullAddress(e.target.value)}
                  className="listing-form-input"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
                <label className="listing-form-label">
                  {t.seller.descLabel}
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="listing-form-input"
                />
              </div>
            </div>

            {/* Photos Upload + Conditional Verification Deed Documents (Hidden for For Rent!) */}
            <div
              className={`grid grid-cols-1 gap-6 ${
                isRentOnly ? '' : 'lg:grid-cols-2'
              }`}
            >
              {/* Property / Apartment Photos Upload */}
              <div className="listing-form-subcard space-y-5 p-5 sm:p-7">
                <h4 className="flex items-center gap-2 font-display text-sm font-bold text-[#0F2D5C] dark:text-white">
                  <ImagePlus className="h-4 w-4 text-[#1D56A3] dark:text-[#93C5FD]" />
                  <span>{t.seller.photosSectionTitle}</span>
                </h4>

                <div className="flex items-start gap-3 rounded-xl border border-amber-300/70 bg-amber-50 p-3.5 text-amber-900 dark:border-amber-300/40 dark:bg-amber-400/15 dark:text-[#FEF3C7]">
                  <AlertTriangle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-amber-600 dark:text-amber-300" />
                  <div className="space-y-0.5">
                    <p className="text-xs font-bold">
                      {t.seller.photoWarningTitle}
                    </p>
                    <p className="text-[11px] leading-relaxed opacity-90">
                      {t.seller.photoWarningDesc}
                    </p>
                  </div>
                </div>

                <label className="listing-form-dropzone py-7">
                  <ImagePlus className="h-6 w-6 text-[#1D56A3] dark:text-[#EBF2FA]" />
                  <span className="text-sm font-semibold text-[#0F2D5C] dark:text-white">
                    {t.seller.pickPhotos} ({files.length})
                  </span>
                  <span className="text-xs text-[#3A5780] dark:text-[#EBF2FA]/80">
                    {t.seller.photoLimitHint}
                  </span>
                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleFilePick}
                    className="hidden"
                  />
                </label>

                {previews.length > 0 && (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                    {previews.map((src, idx) => {
                      const isFlagged = flaggedIndexes.has(idx);
                      return (
                        <div
                          key={src}
                          className={`group relative aspect-[4/3] overflow-hidden rounded-xl border bg-slate-100 dark:bg-[#0A192F]/40 ${
                            isFlagged
                              ? 'border-amber-500 ring-2 ring-amber-400/40'
                              : 'border-slate-200 dark:border-[#DCE7F5]/35'
                          }`}
                        >
                          <img
                            src={src}
                            alt={`preview-${idx}`}
                            className="h-full w-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveFile(idx)}
                            className="absolute top-2 end-2 rounded-lg bg-slate-950/75 p-1.5 text-white opacity-90 hover:bg-red-600"
                            aria-label="Remove image"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleFlagIndex(idx)}
                            className={`absolute bottom-2 start-2 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold backdrop-blur-md transition-colors ${
                              isFlagged
                                ? 'bg-amber-400 text-slate-950'
                                : 'bg-slate-950/65 text-white hover:bg-amber-400 hover:text-slate-950'
                            }`}
                          >
                            <Flag className="h-3 w-3" />
                            <span>
                              {isFlagged
                                ? t.seller.flaggedPhotoActive
                                : t.seller.flagPhotoToggle}
                            </span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Property Ownership / Deed Documents — Shown ONLY for Sale (NOT Rentals) */}
              {!isRentOnly && (
                <div className="listing-form-subcard flex flex-col justify-between space-y-5 p-5 sm:p-7">
                  <div className="space-y-2">
                    <h4 className="flex items-center gap-2 font-display text-sm font-bold text-[#0F2D5C] dark:text-white">
                      <FileCheck2 className="h-4 w-4 text-[#1D56A3] dark:text-[#93C5FD]" />
                      <span>{t.seller.deedSectionTitle}</span>
                    </h4>
                    <p className="text-xs leading-relaxed text-[#3A5780] dark:text-[#EBF2FA]/80">
                      {t.seller.deedSectionDesc}
                    </p>
                  </div>

                  <label className="listing-form-dropzone flex-1 py-7">
                    <Upload className="h-6 w-6 text-[#1D56A3] dark:text-[#EBF2FA]" />
                    <span className="text-sm font-semibold text-[#0F2D5C] dark:text-white">
                      {t.seller.deedPickBtn} ({deedFiles.length})
                    </span>
                    <span className="text-xs text-[#3A5780] dark:text-[#EBF2FA]/80">
                      {t.seller.deedHint}
                    </span>
                    <input
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleDeedPick}
                      className="hidden"
                    />
                  </label>

                  {deedFiles.length > 0 && (
                    <ul className="space-y-2">
                      {deedFiles.map((doc, idx) => (
                        <li
                          key={`${doc.name}-${idx}`}
                          className="flex items-center justify-between gap-2 rounded-xl border border-[#DCE7F5] bg-white px-3 py-2 text-xs text-[#0F2D5C] dark:border-[#DCE7F5]/30 dark:bg-[#0A192F]/45 dark:text-white"
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <FileCheck2 className="h-4 w-4 shrink-0 text-[#1D56A3] dark:text-[#93C5FD]" />
                            <span className="truncate font-medium">{doc.name}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveDeed(idx)}
                            className="shrink-0 rounded-lg p-1 text-[#3A5780] hover:bg-red-500/15 hover:text-red-600 dark:text-[#EBF2FA]/80 dark:hover:text-white"
                            aria-label="Remove document"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {/* Confirmation & Footer Actions */}
            <div className="listing-form-subcard flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
              <div className="space-y-2">
                <label className="flex cursor-pointer items-center gap-3 text-sm font-medium text-[#0F2D5C] dark:text-[#EBF2FA]">
                  <input
                    type="checkbox"
                    checked={confirmedNoPhone}
                    onChange={(e) => setConfirmedNoPhone(e.target.checked)}
                    className="h-4.5 w-4.5 rounded border-[#B6CCE6] accent-[#0F2D5C] focus:ring-[#1D56A3] dark:border-[#DCE7F5]/60 dark:accent-[#3B7DD8]"
                  />
                  <span>{t.seller.confirmNoPhoneUpload}</span>
                </label>
                {!profile && (
                  <p className="text-xs text-[#3A5780] dark:text-[#EBF2FA]/82">
                    {t.seller.signInPrompt}
                  </p>
                )}
              </div>

              <div className="flex shrink-0 items-center justify-end gap-3.5">
                <button
                  type="button"
                  onClick={handleCancelForm}
                  disabled={submitting}
                  className="listing-form-btn-secondary px-6 py-3 text-xs"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={submitting || isBanned || !isConfigured}
                  className="listing-form-btn-primary px-7 py-3 text-sm"
                >
                  {submitting ? t.seller.submitting : t.seller.submitBtn}
                </button>
              </div>
            </div>
          </form>
        </section>
      ) : (
        <div className="glass-panel overflow-hidden">
          {loadingListings ? (
            <p className="p-12 text-center text-sm text-[#3A5780] dark:text-slate-400">
              {t.common.loading}
            </p>
          ) : myListings.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--color-surface-tint)] text-[#1D56A3] dark:text-[#93C5FD]">
                <Building2 className="h-5 w-5" />
              </div>
              <p className="mt-4 max-w-md text-sm text-[#3A5780] dark:text-slate-400">
                {!isConfigured || !profile
                  ? t.seller.myListingsEmptyUnconfigured
                  : t.seller.myListingsEmpty}
              </p>
            </div>
          ) : (
            <ul className="max-h-[calc(100vh-280px)] divide-y divide-[#DCE7F5]/75 overflow-y-auto dark:divide-white/10">
              {myListings.map((item) => {
                const itemOffer = resolvePropertyOfferType(item);
                const itemRentPeriod = resolveRentPeriod(item);
                const itemImages = item.property_images ?? [];
                const coverUrl = itemImages[0]?.public_url;
                return (
                  <li
                    key={item.id}
                    className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-4">
                      <div
                        role={coverUrl ? 'button' : undefined}
                        tabIndex={coverUrl ? 0 : undefined}
                        aria-label={coverUrl ? t.buyer.clickToEnlarge : undefined}
                        onClick={() => {
                          if (coverUrl) {
                            setLightboxState({
                              images: itemImages,
                              activeIndex: 0,
                              title: item.title,
                            });
                          }
                        }}
                        onKeyDown={(e) => {
                          if (coverUrl && (e.key === 'Enter' || e.key === ' ')) {
                            e.preventDefault();
                            setLightboxState({
                              images: itemImages,
                              activeIndex: 0,
                              title: item.title,
                            });
                          }
                        }}
                        className={`group relative h-20 w-24 shrink-0 overflow-hidden rounded-xl border border-[#DCE7F5] bg-[#EBF2FA]/70 dark:border-white/15 dark:bg-slate-800/60 sm:h-24 sm:w-28 ${
                          coverUrl ? 'cursor-zoom-in' : ''
                        }`}
                      >
                        {coverUrl ? (
                          <>
                            <img
                              src={coverUrl}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                            />
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute bottom-1.5 end-1.5 flex h-6 w-6 items-center justify-center rounded-md bg-slate-950/70 text-white opacity-0 transition-opacity group-hover:opacity-100"
                            >
                              <Maximize2 className="h-3 w-3" />
                            </span>
                          </>
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-[#6C86AA] dark:text-slate-400">
                            <Building2 className="h-6 w-6" />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={`status-pill ${
                              item.status === 'approved'
                                ? 'border-emerald-400/30 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                : item.status === 'rejected'
                                  ? 'border-red-400/30 bg-red-500/12 text-red-700 dark:text-red-300'
                                  : 'border-amber-400/30 bg-amber-500/12 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {PROPERTY_STATUS_LABELS_I18N[locale][item.status]}
                          </span>
                          <span className="font-semibold text-[#1D56A3] dark:text-[#BFDBFE]">
                            {OFFER_TYPE_LABELS[locale][itemOffer]}
                          </span>
                          <span aria-hidden="true" className="text-[#9AB1CF] dark:text-slate-500">
                            ·
                          </span>
                          <span className="font-medium text-[#0F2D5C] dark:text-slate-300">
                            {getPaymentOrRentLabel(item, locale)}
                          </span>
                          <span aria-hidden="true" className="text-[#9AB1CF] dark:text-slate-500">
                            ·
                          </span>
                          <span className="text-[#3A5780] dark:text-slate-400 tabular-nums">
                            {formatDateTimeLocalized(item.created_at, locale)}
                          </span>
                        </div>
                        <h4 className="truncate text-base font-bold text-[#0F2D5C] dark:text-white">
                          {item.title}
                        </h4>
                        <p className="text-xs text-[#3A5780] dark:text-slate-400">
                          {item.city} · {item.district} ·{' '}
                          {ORIENTATION_LABELS_I18N[locale][item.orientation]} ·{' '}
                          {item.area_sqm} {t.properties.sqm}
                        </p>
                        {item.status === 'rejected' && item.rejection_reason && (
                          <p className="mt-1 rounded-lg bg-red-500/10 px-3 py-1.5 text-xs text-red-700 dark:text-red-300">
                            {t.seller.rejectionReasonPrefix} {item.rejection_reason}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-2.5 text-end">
                      <div>
                        <p className="font-mono text-base font-bold tabular-nums text-[var(--color-primary)] dark:text-[#93C5FD]">
                          {formatCurrencyEGP(Number(item.price), locale)}
                          {itemOffer === 'rent' && (
                            <span className="ms-1 text-xs font-semibold text-[#3A5780] dark:text-slate-400">
                              {RENT_PERIOD_SHORT_LABELS[locale][itemRentPeriod]}
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-[#3A5780] dark:text-slate-400">
                          {itemImages.length} {t.properties.photos}
                          {(item.deed_images?.length ?? 0) > 0 && (
                            <span>
                              {' '}
                              · {item.deed_images?.length} {t.seller.deedCountSuffix}
                            </span>
                          )}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {item.status === 'approved' && onStartConversationSuccess && (
                          <button
                            type="button"
                            disabled={startingChatId === item.id || isBanned}
                            onClick={() => void handleContactAdminForListing(item)}
                            className="glass-btn-primary px-3.5 py-1.5 text-xs whitespace-nowrap"
                          >
                            <MessageSquare className="h-3.5 w-3.5" />
                            <span>
                              {startingChatId === item.id
                                ? t.common.loading
                                : t.seller.contactAdminListingBtn}
                            </span>
                          </button>
                        )}
                        {onOpenSupportTicket && (
                          <button
                            type="button"
                            disabled={isBanned}
                            onClick={() => onOpenSupportTicket(item)}
                            className="glass-btn-secondary px-3.5 py-1.5 text-xs whitespace-nowrap"
                          >
                            <LifeBuoy className="h-3.5 w-3.5 text-[var(--color-secondary)]" />
                            <span>{t.seller.supportListingBtn}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {lightboxState && (
        <ImageLightboxModal
          images={lightboxState.images}
          activeIndex={lightboxState.activeIndex}
          title={lightboxState.title}
          onChangeIndex={(nextIndex) =>
            setLightboxState((curr) =>
              curr ? { ...curr, activeIndex: nextIndex } : curr
            )
          }
          onClose={() => setLightboxState(null)}
          closeLabel={t.common.close}
        />
      )}
    </div>
  );
}
