import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BadgeCheck,
  Building2,
  Clock,
  Headphones,
  MapPin,
  Maximize2,
  MessageSquare,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  ConversationRecord,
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
  PROPERTY_TYPE_LABELS_I18N,
  ROLE_LABELS_I18N,
} from '../../lib/i18n';
import { formatCurrencyEGP, getInitials } from '../../lib/formatters';
import { formatAppError } from '../../lib/normalizers';
import {
  ACTIVE_PAYMENT_TERMS,
  getPaymentOrRentLabel,
  matchesOfferFilter,
  normalizePaymentTerms,
  OFFER_TYPE_LABELS,
  RENT_PERIOD_SHORT_LABELS,
  resolvePropertyOfferType,
  resolveRentPeriod,
  stripOfferMetadataLines,
} from '../../lib/offerTerms';
import { isUserVerified } from '../../lib/verification';
import {
  fetchApprovedProperties,
  resolveMediatorRecipientId,
  startOrGetConversation,
} from '../../services/userPortalService';
import { ImageLightboxModal } from '../ImageLightboxModal';
import { ArchitecturalGlassBanner } from './ArchitecturalGlassBanner';
import { supabase } from '../../lib/supabase';

interface BuyerPortalViewProps {
  profile: Profile | null;
  isConfigured: boolean;
  onRequireAuth: () => void;
  onStartConversationSuccess: (conversation: ConversationRecord) => void;
  onOpenChats?: () => void;
  onSuccess?: (msg: string) => void;
  onError: (msg: string) => void;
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

export function BuyerPortalView({
  profile,
  isConfigured,
  onRequireAuth,
  onStartConversationSuccess,
  onOpenChats,
  onSuccess,
  onError,
}: BuyerPortalViewProps) {
  const { locale, isRtl } = usePreferences();
  const t = getDict(locale);

  const [offerType, setOfferType] = useState<'all' | 'sale' | 'rent'>('all');
  const [city, setCity] = useState('');
  const [orientation, setOrientation] = useState<Orientation | ''>('');
  const [propertyType, setPropertyType] = useState<PropertyType | ''>('');
  const [paymentTermsFilter, setPaymentTermsFilter] = useState<PaymentTerms | ''>('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [minRooms, setMinRooms] = useState('');

  const [listings, setListings] = useState<PropertyRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<PropertyRecord | null>(null);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [startingChat, setStartingChat] = useState(false);
  const [brokenAvatarIds, setBrokenAvatarIds] = useState<Record<string, boolean>>({});
  const [lightboxState, setLightboxState] = useState<{
    images: PropertyImage[];
    activeIndex: number;
    title: string;
  } | null>(null);

  const requestSeqRef = useRef(0);

  const loadApproved = useCallback(async () => {
    if (!isConfigured) return;
    const seq = ++requestSeqRef.current;
    setLoading(true);
    try {
      const rows = await fetchApprovedProperties({
        city,
        orientation,
        propertyType,
        paymentTerms: offerType === 'rent' ? '' : paymentTermsFilter,
        minPrice: minPrice ? Number(minPrice) : undefined,
        maxPrice: maxPrice ? Number(maxPrice) : undefined,
        minRooms: minRooms ? Number(minRooms) : undefined,
      });
      if (seq === requestSeqRef.current) {
        setListings(rows);
        setSelected((curr) => {
          if (!curr) return null;
          const refreshed = rows.find((item) => item.id === curr.id);
          if (!refreshed) {
            setLightboxState(null);
            return null;
          }
          return refreshed;
        });
      }
    } catch (err) {
      if (seq === requestSeqRef.current) {
        console.error('[buyer] failed to load approved properties:', err);
        onError(formatAppError(err, 'Failed to load approved properties'));
      }
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [
    isConfigured,
    city,
    orientation,
    propertyType,
    offerType,
    paymentTermsFilter,
    minPrice,
    maxPrice,
    minRooms,
    onError,
  ]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadApproved();
    }, 280);
    return () => {
      window.clearTimeout(timer);
    };
  }, [loadApproved]);

  useEffect(() => {
    const client = supabase;
    if (!isConfigured || !client) return;

    let refreshTimer: number | null = null;
    const scheduleRefresh = () => {
      if (refreshTimer !== null) {
        window.clearTimeout(refreshTimer);
      }
      refreshTimer = window.setTimeout(() => {
        refreshTimer = null;
        void loadApproved();
      }, 220);
    };

    const channel = client
      .channel('buyer-approved-properties-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'properties' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const deletedId = (payload.old as { id?: string } | null)?.id;
            if (deletedId) {
              setListings((prev) => prev.filter((item) => item.id !== deletedId));
              setSelected((curr) => {
                if (curr?.id === deletedId) {
                  setLightboxState(null);
                  return null;
                }
                return curr;
              });
            }
          }
          scheduleRefresh();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'property_images' },
        () => {
          scheduleRefresh();
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'profiles' },
        () => {
          scheduleRefresh();
        }
      )
      .subscribe();

    return () => {
      if (refreshTimer !== null) {
        window.clearTimeout(refreshTimer);
      }
      void client.removeChannel(channel);
    };
  }, [isConfigured, loadApproved]);

  const visibleListings = useMemo(() => {
    return listings.filter((item) => {
      if (!matchesOfferFilter(item, offerType)) return false;
      if (offerType !== 'rent' && paymentTermsFilter) {
        if (resolvePropertyOfferType(item) === 'rent') return false;
        if (
          normalizePaymentTerms(item.payment_terms) !==
          normalizePaymentTerms(paymentTermsFilter)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [listings, offerType, paymentTermsFilter]);

  const handleOfferTabChange = (next: 'all' | 'sale' | 'rent') => {
    setOfferType(next);
    if (next === 'rent') {
      setPaymentTermsFilter('');
    }
  };

  const handleReset = () => {
    setOfferType('all');
    setCity('');
    setOrientation('');
    setPropertyType('');
    setPaymentTermsFilter('');
    setMinPrice('');
    setMaxPrice('');
    setMinRooms('');
  };

  const handleCloseDetails = () => {
    setSelected(null);
  };

  const handleOpenLightbox = (
    images: PropertyImage[] | undefined,
    index: number,
    title: string
  ) => {
    if (!images || images.length === 0) return;
    setLightboxState({
      images,
      activeIndex: Math.min(Math.max(index, 0), images.length - 1),
      title,
    });
  };

  const handleContactMediator = async (property: PropertyRecord) => {
    if (!profile) {
      onRequireAuth();
      return;
    }
    if (profile.is_banned) {
      onError(t.common.bannedBanner);
      return;
    }
    setStartingChat(true);
    try {
      const mediatorTargetId = await resolveMediatorRecipientId({
        currentUserId: profile.id,
        propertyBrokerId: property.broker_id,
        propertyOwnerId: property.owner_id,
      });

      if (!mediatorTargetId || mediatorTargetId === profile.id) {
        if (property.owner_id === profile.id) {
          handleCloseDetails();
          onSuccess?.(
            locale === 'ar'
              ? 'هذا العقار خاص بحسابك — يمكنك متابعة استفسارات المشترين من قسم المحادثات.'
              : 'This listing belongs to your account — you can monitor buyer inquiries in Messages.'
          );
          onOpenChats?.();
        } else {
          onError(
            locale === 'ar'
              ? 'لا يوجد وسيط إداري متاح حالياً. يرجى المحاولة لاحقاً أو التواصل مع الدعم.'
              : 'No Admin mediator account is currently available. Please try again later or contact Support.'
          );
        }
        return;
      }

      const conv = await startOrGetConversation({
        buyerId: profile.id,
        propertyId: property.id,
        counterpartyId: mediatorTargetId,
        counterpartyType: 'broker',
      });
      handleCloseDetails();
      onStartConversationSuccess(conv);
    } catch (err) {
      console.error('[buyer] failed to start mediator chat:', err);
      onError(formatAppError(err, 'Failed to start chat'));
    } finally {
      setStartingChat(false);
    }
  };

  const selectedOffer = selected ? resolvePropertyOfferType(selected) : 'sale';
  const selectedRentPeriod = selected ? resolveRentPeriod(selected) : 'monthly';
  const selectedCleanDescription = selected
    ? stripOfferMetadataLines(selected.description)
    : '';

  return (
    <div className="space-y-8">
      {/* Architectural Navy-Glass Filter Banner */}
      <ArchitecturalGlassBanner className="p-6 sm:p-8 lg:p-9">
        <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#DCE7F5]/35 bg-[#EBF2FA]/15 text-white backdrop-blur-md">
              <Search className="h-5 w-5" />
            </span>
            <h2 className="font-display text-lg font-bold text-white sm:text-xl">
              {t.buyer.filterTitle}
            </h2>
          </div>
          <span className="arch-glass-badge">
            <ShieldCheck className="h-3.5 w-3.5 text-[#93C5FD]" />
            <span>{t.buyer.approvedOnlyNote}</span>
          </span>
        </div>

        {/* Offer Type Selectable Frosted Pills */}
        <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
          <div className="arch-glass-pill-group" role="tablist" aria-label={t.buyer.filterTitle}>
            {(
              [
                { id: 'all', label: t.buyer.offerAll },
                { id: 'sale', label: t.buyer.offerSale },
                { id: 'rent', label: t.buyer.offerRent },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={offerType === opt.id}
                onClick={() => handleOfferTabChange(opt.id)}
                className={
                  offerType === opt.id ? 'arch-glass-pill-active' : 'arch-glass-pill'
                }
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div
          className={`grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 ${
            offerType === 'rent' ? 'xl:grid-cols-6' : 'xl:grid-cols-7'
          }`}
        >
          <input
            type="text"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder={t.buyer.cityPlaceholder}
            aria-label={t.buyer.cityPlaceholder}
            className="arch-glass-input"
          />

          <select
            value={orientation}
            onChange={(e) => setOrientation(e.target.value as Orientation | '')}
            aria-label={t.buyer.orientationAny}
            className="arch-glass-input"
          >
            <option value="">{t.buyer.orientationAny}</option>
            {ORIENTATIONS.map((ori) => (
              <option key={ori} value={ori}>
                {ORIENTATION_LABELS_I18N[locale][ori]}
              </option>
            ))}
          </select>

          <select
            value={propertyType}
            onChange={(e) => setPropertyType(e.target.value as PropertyType | '')}
            aria-label={t.buyer.typeAny}
            className="arch-glass-input"
          >
            <option value="">{t.buyer.typeAny}</option>
            {(Object.keys(PROPERTY_TYPE_LABELS_I18N[locale]) as PropertyType[]).map(
              (type) => (
                <option key={type} value={type}>
                  {PROPERTY_TYPE_LABELS_I18N[locale][type]}
                </option>
              )
            )}
          </select>

          {offerType !== 'rent' && (
            <select
              value={paymentTermsFilter}
              onChange={(e) =>
                setPaymentTermsFilter(e.target.value as PaymentTerms | '')
              }
              aria-label={t.buyer.paymentAny}
              className="arch-glass-input"
            >
              <option value="">{t.buyer.paymentAny}</option>
              {ACTIVE_PAYMENT_TERMS.map((term) => (
                <option key={term} value={term}>
                  {PAYMENT_TERMS_LABELS_I18N[locale][term]}
                </option>
              ))}
            </select>
          )}

          <input
            type="number"
            min={0}
            value={minPrice}
            onChange={(e) => setMinPrice(e.target.value)}
            placeholder={t.buyer.minPricePlaceholder}
            aria-label={t.buyer.minPricePlaceholder}
            className="arch-glass-input font-mono tabular-nums"
          />

          <input
            type="number"
            min={0}
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            placeholder={t.buyer.maxPricePlaceholder}
            aria-label={t.buyer.maxPricePlaceholder}
            className="arch-glass-input font-mono tabular-nums"
          />

          <div className="space-y-2">
            <select
              value={['1', '2', '3', '4', '5'].includes(minRooms) ? minRooms : minRooms ? 'other' : ''}
              onChange={(e) => {
                const val = e.target.value;
                if (val === 'other') {
                  setMinRooms('6');
                } else {
                  setMinRooms(val);
                }
              }}
              aria-label={t.buyer.roomsAny}
              className="arch-glass-input"
            >
              <option value="">{t.buyer.roomsAny}</option>
              <option value="1">1+</option>
              <option value="2">2+</option>
              <option value="3">3+</option>
              <option value="4">4+</option>
              <option value="5">5+</option>
              <option value="other">{locale === 'ar' ? 'أخرى (رقم مخصص)...' : 'Other (Custom)...'}</option>
            </select>
            {minRooms && !['1', '2', '3', '4', '5', ''].includes(minRooms) && (
              <input
                type="number"
                min={1}
                value={minRooms}
                onChange={(e) => setMinRooms(e.target.value)}
                placeholder={locale === 'ar' ? 'أدخل عدد الغرف...' : 'Enter rooms...'}
                className="arch-glass-input font-mono tabular-nums"
              />
            )}
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-end gap-3.5 border-t border-[#DCE7F5]/20 pt-5">
          <button
            type="button"
            onClick={handleReset}
            className="arch-glass-btn-secondary px-5 py-2.5"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{t.buyer.resetFilters}</span>
          </button>
          <button
            type="button"
            onClick={() => void loadApproved()}
            className="arch-glass-btn-primary px-6 py-2.5"
          >
            <Search className="h-3.5 w-3.5" />
            <span>{t.buyer.applyFilters}</span>
          </button>
        </div>
      </ArchitecturalGlassBanner>

      {/* Approved Listings Horizontal List (Image on LEFT, Details Alongside) */}
      {loading ? (
        <div className="glass-panel p-14 text-center text-sm text-[#3A5780] dark:text-slate-400">
          {t.common.loading}
        </div>
      ) : visibleListings.length === 0 ? (
        <div className="glass-panel flex flex-col items-center justify-center px-6 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--color-surface-tint)] text-[var(--color-secondary)]">
            <Building2 className="h-5 w-5" />
          </div>
          <h3 className="mt-4 font-display text-base font-semibold text-[#0F2D5C] dark:text-white">
            {t.buyer.emptyTitle}
          </h3>
          <p className="mt-1.5 max-w-md text-sm text-[#3A5780] dark:text-slate-400">
            {!isConfigured ? t.buyer.emptyUnconfigured : t.buyer.emptyReady}
          </p>
        </div>
      ) : (
        <div className="darlink-enter flex flex-col gap-5">
          {visibleListings.map((item) => {
            const images = item.property_images ?? [];
            const cover = images[0]?.public_url;
            const ownerVerified = isUserVerified(item.owner);
            const itemOffer = resolvePropertyOfferType(item);
            const itemRentPeriod = resolveRentPeriod(item);
            const cleanDesc = stripOfferMetadataLines(item.description);

            return (
              <article
                key={item.id}
                dir="ltr"
                onClick={() => {
                  setSelected(item);
                  setActivePhotoIndex(0);
                }}
                className="glass-panel group flex cursor-pointer flex-col overflow-hidden hover:-translate-y-0.5 hover:border-[var(--color-secondary)]/55 sm:h-[236px] sm:flex-row sm:items-stretch md:h-[212px]"
              >
                {/* Balanced Property Image on LEFT side — Click opens full-size lightbox */}
                <div
                  role={cover ? 'button' : undefined}
                  tabIndex={cover ? 0 : undefined}
                  aria-label={cover ? t.buyer.clickToEnlarge : undefined}
                  onClick={(e) => {
                    if (!cover) return;
                    e.stopPropagation();
                    handleOpenLightbox(images, 0, item.title);
                  }}
                  onKeyDown={(e) => {
                    if (!cover) return;
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      e.stopPropagation();
                      handleOpenLightbox(images, 0, item.title);
                    }
                  }}
                  className={`relative aspect-[16/10] w-full shrink-0 overflow-hidden bg-[#EBF2FA] dark:bg-slate-800/60 sm:aspect-auto sm:h-full sm:w-[240px] md:w-[280px] lg:w-[310px] ${
                    cover ? 'cursor-zoom-in' : ''
                  }`}
                >
                  {cover ? (
                    <>
                      <img
                        src={cover}
                        alt={`${item.title} — ${item.city}, ${item.district}`}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-105"
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute bottom-3 right-3 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#0A192F]/70 text-white opacity-0 backdrop-blur-sm transition-opacity duration-150 group-hover:opacity-100"
                      >
                        <Maximize2 className="h-4 w-4" />
                      </span>
                    </>
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[#6C86AA] dark:text-slate-400">
                      <Building2 className="h-10 w-10" />
                    </div>
                  )}

                  <span className="status-pill absolute top-3 left-3 border-white/40 bg-[#0A192F]/72 text-white backdrop-blur-md">
                    {ORIENTATION_LABELS_I18N[locale][item.orientation]}
                  </span>
                </div>

                {/* Details Alongside (respects active RTL / LTR direction) */}
                <div
                  dir={isRtl ? 'rtl' : 'ltr'}
                  className="flex min-w-0 flex-1 flex-col justify-between gap-3 p-4.5 sm:px-6 sm:py-4.5"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <div className="flex items-baseline gap-x-2">
                        <p className="font-mono text-xl font-bold leading-tight tabular-nums text-[var(--color-primary)] dark:text-[#93C5FD]">
                          {formatCurrencyEGP(Number(item.price), locale)}
                        </p>
                        {itemOffer === 'rent' && (
                          <span className="text-xs font-semibold text-[#3A5780] dark:text-slate-400 whitespace-nowrap">
                            {RENT_PERIOD_SHORT_LABELS[locale][itemRentPeriod]}
                          </span>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-2 text-xs">
                        <span className="font-semibold text-[#1D56A3] dark:text-[#BFDBFE] whitespace-nowrap">
                          {OFFER_TYPE_LABELS[locale][itemOffer]}
                        </span>
                        <span aria-hidden="true" className="text-[#9AB1CF] dark:text-slate-600">
                          ·
                        </span>
                        <span className="inline-flex items-center gap-1 font-medium text-[#0F2D5C] dark:text-slate-300 whitespace-nowrap">
                          {ownerVerified ? (
                            <>
                              <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-[#1D56A3] dark:text-[#93C5FD]" />
                              <span>{t.profile.verifiedBadge}</span>
                            </>
                          ) : (
                            <>
                              <Clock className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-300" />
                              <span>{t.profile.pendingVerificationBadge}</span>
                            </>
                          )}
                        </span>
                      </div>
                    </div>

                    <h4 className="line-clamp-1 font-display text-lg font-bold leading-snug text-[#0F2D5C] dark:text-white">
                      {item.title}
                    </h4>

                    <p className="flex min-w-0 items-center gap-1.5 truncate text-xs leading-5 text-[#3A5780] dark:text-slate-400">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-[#1D56A3] dark:text-[#93C5FD]" />
                      <span className="truncate">
                        {item.city} · {item.district}
                      </span>
                      <span aria-hidden="true" className="shrink-0">
                        ·
                      </span>
                      <span className="shrink-0">
                        {PROPERTY_TYPE_LABELS_I18N[locale][item.property_type]}
                      </span>
                      <span aria-hidden="true" className="shrink-0">
                        ·
                      </span>
                      <span className="shrink-0 font-semibold text-[#0F2D5C] dark:text-slate-300">
                        {getPaymentOrRentLabel(item, locale)}
                      </span>
                    </p>

                    {cleanDesc && (
                      <p className="line-clamp-1 text-xs leading-5 text-[#3A5780] dark:text-slate-300/90">
                        {cleanDesc}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#DCE7F5]/85 pt-3.5 dark:border-white/10">
                    <div className="flex flex-wrap items-center gap-2.5 text-xs font-medium text-[#0F2D5C] dark:text-slate-300">
                      <span className="font-mono tabular-nums whitespace-nowrap">
                        {item.area_sqm} {t.properties.sqm}
                      </span>
                      <span aria-hidden="true" className="text-[#9AB1CF] dark:text-slate-500">
                        ·
                      </span>
                      <span className="tabular-nums whitespace-nowrap">
                        {item.rooms} {t.buyer.roomsUnit}
                      </span>
                      <span aria-hidden="true" className="text-[#9AB1CF] dark:text-slate-500">
                        ·
                      </span>
                      <span className="tabular-nums whitespace-nowrap">
                        {item.bathrooms} {t.buyer.bathsUnit}
                      </span>
                      {images.length > 0 && (
                        <>
                          <span aria-hidden="true" className="text-[#9AB1CF] dark:text-slate-500">
                            ·
                          </span>
                          <span className="tabular-nums text-[#3A5780] dark:text-slate-400 whitespace-nowrap">
                            {images.length} {t.properties.photos}
                          </span>
                        </>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelected(item);
                        setActivePhotoIndex(0);
                      }}
                      className="glass-btn-primary shrink-0 px-5 py-2 text-xs whitespace-nowrap"
                    >
                      {t.buyer.viewDetails}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Property Details Modal (Light & Dark Mode Adaptive) */}
      {selected && (
        <div
          onClick={handleCloseDetails}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A192F]/55 p-4 backdrop-blur-md dark:bg-[#040B16]/78 sm:p-6 lg:p-8"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="darlink-modal-enter max-h-[92vh] w-full max-w-5xl overflow-y-auto rounded-[28px] border border-[#DCE7F5] bg-white/98 shadow-[0_24px_70px_rgba(15,45,92,0.22)] dark:border-[#1F3D66] dark:bg-[#0F2342]/96 dark:shadow-[0_28px_80px_rgba(2,6,23,0.72)]"
          >
            <div className="p-6 sm:p-9 lg:p-10">
              {/* Header */}
              <div className="mb-7 flex items-start justify-between gap-5">
                <div className="min-w-0 flex-1 space-y-3">
                  <div className="flex flex-wrap items-center gap-3 text-xs text-[#3A5780] dark:text-[#CBD5E1]">
                    <span className="font-semibold text-[#1D56A3] dark:text-[#BFDBFE]">
                      {OFFER_TYPE_LABELS[locale][selectedOffer]}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {PROPERTY_TYPE_LABELS_I18N[locale][selected.property_type]}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-[#1D56A3] dark:text-[#93C5FD]" />
                      <span>
                        {selected.city} · {selected.district}
                      </span>
                    </span>
                  </div>
                  <h2 className="font-display text-xl font-bold leading-snug text-[#0F2D5C] dark:text-white sm:text-2xl lg:text-3xl">
                    {selected.title}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={handleCloseDetails}
                  className="inline-flex shrink-0 items-center justify-center rounded-xl border border-[#DCE7F5] bg-[#EBF2FA]/70 p-2.5 text-[#0F2D5C] transition-all hover:border-[#1D56A3]/45 hover:bg-[#EBF2FA] dark:border-[#244572] dark:bg-[#152E52] dark:text-white dark:hover:bg-[#1C3D6B]"
                  aria-label={t.common.close}
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Balanced Image Gallery — Click opens full-size lightbox */}
              <div className="mb-8 space-y-4">
                <div
                  role={
                    selected.property_images?.[activePhotoIndex]?.public_url
                      ? 'button'
                      : undefined
                  }
                  tabIndex={
                    selected.property_images?.[activePhotoIndex]?.public_url
                      ? 0
                      : undefined
                  }
                  aria-label={t.buyer.clickToEnlarge}
                  onClick={() =>
                    handleOpenLightbox(
                      selected.property_images,
                      activePhotoIndex,
                      selected.title
                    )
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleOpenLightbox(
                        selected.property_images,
                        activePhotoIndex,
                        selected.title
                      );
                    }
                  }}
                  className={`group relative aspect-[16/9] max-h-[390px] w-full overflow-hidden rounded-2xl border border-[#DCE7F5] bg-[#EBF2FA] shadow-[0_12px_30px_rgba(15,45,92,0.12)] dark:border-[#244572] dark:bg-[#0A192F]/55 dark:shadow-[0_14px_36px_rgba(2,6,23,0.45)] ${
                    selected.property_images?.[activePhotoIndex]?.public_url
                      ? 'cursor-zoom-in'
                      : ''
                  }`}
                >
                  {selected.property_images?.[activePhotoIndex]?.public_url ? (
                    <>
                      <img
                        src={selected.property_images[activePhotoIndex].public_url}
                        alt={`${selected.title} — ${selected.city}`}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute bottom-3.5 end-3.5 inline-flex items-center gap-1.5 rounded-lg bg-[#0A192F]/72 px-3 py-1.5 text-[11px] font-semibold text-white backdrop-blur-md transition-opacity duration-150 group-hover:opacity-100 sm:opacity-90"
                      >
                        <Maximize2 className="h-3.5 w-3.5" />
                        <span>{t.buyer.clickToEnlarge}</span>
                      </span>
                    </>
                  ) : (
                    <div className="flex h-full items-center justify-center text-[#9CA3AF] dark:text-[#EBF2FA]/45">
                      <Building2 className="h-14 w-14" />
                    </div>
                  )}
                  <span className="inline-flex items-center rounded-full border border-white/40 bg-[#0A192F]/72 px-4 py-1.5 text-[11px] font-semibold text-white backdrop-blur-md absolute top-4 start-4">
                    {ORIENTATION_LABELS_I18N[locale][selected.orientation]}
                  </span>
                </div>

                {(selected.property_images?.length ?? 0) > 1 && (
                  <div className="flex gap-3 overflow-x-auto pb-1">
                    {selected.property_images?.map((img, idx) => (
                      <button
                        key={img.id}
                        type="button"
                        onClick={() => setActivePhotoIndex(idx)}
                        className={`h-16 w-24 shrink-0 overflow-hidden rounded-xl border-2 transition-all ${
                          idx === activePhotoIndex
                            ? 'border-[#1D56A3] shadow-[0_0_0_2px_rgba(29,86,163,0.3)] opacity-100 dark:border-[#93C5FD]'
                            : 'border-[#DCE7F5] opacity-65 hover:opacity-100 dark:border-[#244572]'
                        }`}
                      >
                        <img
                          src={img.public_url}
                          alt={`${selected.title} — ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Price & Payment / Rent Terms */}
              <div className="mb-8 flex flex-wrap items-center justify-between gap-5 rounded-2xl border border-[#DCE7F5] bg-[#EBF2FA]/65 p-6 dark:border-[#244572] dark:bg-[#152E52]/80">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-baseline gap-2.5">
                    <p className="font-mono text-2xl font-bold tabular-nums text-[#0F2D5C] dark:text-white sm:text-3xl">
                      {formatCurrencyEGP(Number(selected.price), locale)}
                    </p>
                    {selectedOffer === 'rent' && (
                      <span className="text-sm font-semibold text-[#3A5780] dark:text-[#CBD5E1]">
                        {RENT_PERIOD_SHORT_LABELS[locale][selectedRentPeriod]}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#3A5780] dark:text-[#CBD5E1]">
                    {t.properties.payment}:{' '}
                    <span className="font-semibold text-[#0F2D5C] dark:text-white">
                      {getPaymentOrRentLabel(selected, locale)}
                    </span>
                  </p>
                </div>
                <div className="flex items-start gap-2.5 rounded-xl border border-[#DCE7F5] bg-white/90 px-4.5 py-3 text-xs leading-relaxed text-[#0F2D5C] dark:border-[#244572] dark:bg-[#0A192F]/55 dark:text-[#EBF2FA]">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#1D56A3] dark:text-[#93C5FD]" />
                  <span>
                    {selected.city} / {selected.district} — {selected.full_address}
                  </span>
                </div>
              </div>

              {/* Compact, well-proportioned Specifications Grid */}
              <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
                {[
                  {
                    label: t.properties.area,
                    value: `${selected.area_sqm} ${t.properties.sqm}`,
                    mono: true,
                  },
                  { label: t.properties.rooms, value: String(selected.rooms), mono: true },
                  {
                    label: t.properties.bathrooms,
                    value: String(selected.bathrooms),
                    mono: true,
                  },
                  {
                    label: t.properties.floor,
                    value: String(selected.floor_number),
                    mono: true,
                  },
                  {
                    label: t.properties.finishing,
                    value: FINISHING_LABELS_I18N[locale][selected.finishing_status],
                    mono: false,
                  },
                  {
                    label: t.properties.orientation,
                    value: ORIENTATION_LABELS_I18N[locale][selected.orientation],
                    mono: false,
                  },
                ].map((spec) => (
                  <div
                    key={spec.label}
                    className="flex min-w-0 flex-col justify-center rounded-xl border border-[#DCE7F5] bg-white px-3.5 py-3.5 shadow-[0_3px_12px_rgba(15,45,92,0.04)] transition-transform duration-150 hover:-translate-y-0.5 dark:border-[#244572] dark:bg-[#152E52]/80 dark:shadow-none"
                  >
                    <p className="text-[11px] font-medium text-[#3A5780] dark:text-[#CBD5E1]/75">
                      {spec.label}
                    </p>
                    <p
                      className={`mt-1 text-sm font-semibold leading-snug text-[#0F2D5C] dark:text-white ${
                        spec.mono ? 'font-mono tabular-nums' : ''
                      }`}
                    >
                      {spec.value}
                    </p>
                  </div>
                ))}
              </div>

              {/* Clean Description (metadata lines stripped) */}
              {selectedCleanDescription && (
                <div className="mt-8 space-y-2.5 rounded-2xl border border-[#DCE7F5] bg-[#EBF2FA]/45 p-6 dark:border-[#244572] dark:bg-[#152E52]/65">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-[#1D56A3] dark:text-[#93C5FD]">
                    {t.properties.description}
                  </h3>
                  <p className="whitespace-pre-line text-sm leading-relaxed text-[#2B4C7E] dark:text-[#EBF2FA]/92">
                    {selectedCleanDescription}
                  </p>
                </div>
              )}

              {/* Lister / Mediator Public Info */}
              <div className="mt-10 pt-2">
                <h3 className="text-sm font-semibold text-[#0F2D5C] dark:text-white">
                  {t.buyer.listerSectionTitle}
                </h3>

                <div className="mt-4 mb-6">
                  <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-medium leading-snug text-emerald-800 dark:border-emerald-300/38 dark:bg-emerald-500/18 dark:text-emerald-100">
                    <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-300" />
                    <span>{t.buyer.privacyProtectedNote}</span>
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  {/* Property Owner Card with Avatar or Initials (e.g. MA) */}
                  <div className="flex items-center gap-4 rounded-2xl border border-[#DCE7F5] bg-white p-5 shadow-[0_4px_16px_rgba(15,45,92,0.05)] dark:border-[#244572] dark:bg-[#152E52]/80 sm:p-6">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#DCE7F5] bg-[#EBF2FA] font-display text-sm font-bold text-[#0F2D5C] dark:border-[#3B7DD8]/40 dark:bg-[#1D56A3]/30 dark:text-white">
                      {selected.owner?.avatar_url &&
                      !brokenAvatarIds[selected.owner.id] ? (
                        <img
                          src={selected.owner.avatar_url}
                          alt={selected.owner.full_name}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setBrokenAvatarIds((prev) => ({
                              ...prev,
                              [selected.owner!.id]: true,
                            }))
                          }
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span>{getInitials(selected.owner?.full_name)}</span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <p className="text-xs text-[#3A5780] dark:text-[#CBD5E1]/80">
                        {t.buyer.listerOwnerLabel}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[#0F2D5C] dark:text-white">
                          {selected.owner?.full_name || '—'}
                        </span>
                        {isUserVerified(selected.owner) ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700 whitespace-nowrap dark:border-emerald-300/40 dark:bg-emerald-500/20 dark:text-emerald-100">
                            <BadgeCheck className="h-3 w-3 shrink-0" />
                            <span>{t.profile.verifiedBadge}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[10px] font-semibold text-amber-800 whitespace-nowrap dark:border-amber-300/40 dark:bg-amber-400/20 dark:text-amber-100">
                            <Clock className="h-3 w-3 shrink-0" />
                            <span>{t.profile.pendingVerificationBadge}</span>
                          </span>
                        )}
                      </div>
                      {selected.owner?.role && (
                        <p className="text-[11px] text-[#3A5780] dark:text-[#CBD5E1]/75">
                          {ROLE_LABELS_I18N[locale][selected.owner.role]}
                        </p>
                      )}
                    </div>
                  </div>

                  {selected.broker && (
                    <div className="flex items-center gap-4 rounded-2xl border border-[#DCE7F5] bg-white p-5 shadow-[0_4px_16px_rgba(15,45,92,0.05)] dark:border-[#244572] dark:bg-[#152E52]/80 sm:p-6">
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#DCE7F5] bg-[#EBF2FA] font-display text-sm font-bold text-[#1D56A3] dark:border-[#3B7DD8]/40 dark:bg-[#1D56A3]/30 dark:text-[#93C5FD]">
                        {selected.broker.avatar_url &&
                        !brokenAvatarIds[selected.broker.id] ? (
                          <img
                            src={selected.broker.avatar_url}
                            alt={selected.broker.full_name}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setBrokenAvatarIds((prev) => ({
                                ...prev,
                                [selected.broker!.id]: true,
                              }))
                            }
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <Headphones className="h-5 w-5" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <p className="text-xs text-[#3A5780] dark:text-[#CBD5E1]/80">
                          {t.buyer.listerBrokerLabel}
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-[#0F2D5C] dark:text-white">
                            {selected.broker.full_name}
                          </span>
                          {isUserVerified(selected.broker) ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700 whitespace-nowrap dark:border-emerald-300/40 dark:bg-emerald-500/20 dark:text-emerald-100">
                              <BadgeCheck className="h-3 w-3 shrink-0" />
                              <span>{t.profile.verifiedBadge}</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[10px] font-semibold text-amber-800 whitespace-nowrap dark:border-amber-300/40 dark:bg-amber-400/20 dark:text-amber-100">
                              <Clock className="h-3 w-3 shrink-0" />
                              <span>{t.profile.pendingVerificationBadge}</span>
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#3A5780] dark:text-[#CBD5E1]/75">
                          {ROLE_LABELS_I18N[locale][selected.broker.role]}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Admin Mediator Single Contact Action (clearly separated below owner card) */}
              <div className="mt-10 rounded-2xl border border-[#DCE7F5] bg-[#EBF2FA] p-6 shadow-[0_8px_24px_rgba(15,45,92,0.08)] dark:border-[#3B7DD8]/40 dark:bg-[#1D56A3]/26 sm:p-7">
                <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
                  <div className="flex min-w-0 flex-1 items-start gap-4">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#DCE7F5] bg-white text-[#1D56A3] shadow-sm dark:border-[#DCE7F5]/35 dark:bg-[#EBF2FA]/15 dark:text-[#93C5FD]">
                      <ShieldCheck className="h-5.5 w-5.5" />
                    </span>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <p className="font-display text-base font-bold text-[#0F2D5C] dark:text-white">
                        {t.buyer.mediatorCardTitle}
                      </p>
                      <p className="text-xs leading-relaxed text-[#3A5780] whitespace-normal break-words dark:text-[#EBF2FA]/88">
                        {t.buyer.mediatorCardDesc}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={startingChat}
                    onClick={() => void handleContactMediator(selected)}
                    className="inline-flex w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-br from-[#0F2D5C] to-[#1D56A3] px-8 py-3.5 text-sm font-bold text-white shadow-[0_8px_22px_rgba(15,45,92,0.28)] transition-all duration-150 hover:-translate-y-0.5 hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-55 md:w-auto whitespace-nowrap dark:border dark:border-[#DCE7F5]/85 dark:from-white dark:to-[#EBF2FA] dark:text-[#0A192F]"
                  >
                    <MessageSquare className="h-4 w-4 shrink-0" />
                    <span>
                      {startingChat
                        ? t.common.loading
                        : t.buyer.contactMediatorBtn}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full-Size Property Image Lightbox */}
      {lightboxState && (
        <ImageLightboxModal
          images={lightboxState.images}
          activeIndex={lightboxState.activeIndex}
          title={lightboxState.title}
          closeLabel={t.common.close}
          onChangeIndex={(nextIndex) =>
            setLightboxState((prev) =>
              prev ? { ...prev, activeIndex: nextIndex } : null
            )
          }
          onClose={() => setLightboxState(null)}
        />
      )}
    </div>
  );
}
