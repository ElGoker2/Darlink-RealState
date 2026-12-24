import { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Headphones,
  LifeBuoy,
  MapPin,
  MessageSquare,
  RotateCcw,
  Search,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import type {
  ConversationRecord,
  Orientation,
  Profile,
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
import { formatCurrencyEGP } from '../../lib/formatters';
import { formatAppError } from '../../lib/normalizers';
import {
  fetchApprovedProperties,
  startOrGetConversation,
} from '../../services/userPortalService';
import { SupportTicketModal } from './SupportTicketModal';

interface BuyerPortalViewProps {
  profile: Profile | null;
  isConfigured: boolean;
  onRequireAuth: () => void;
  onStartConversationSuccess: (conversation: ConversationRecord) => void;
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
  onError,
}: BuyerPortalViewProps) {
  const { locale } = usePreferences();
  const t = getDict(locale);

  const [city, setCity] = useState('');
  const [orientation, setOrientation] = useState<Orientation | ''>('');
  const [propertyType, setPropertyType] = useState<PropertyType | ''>('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [minRooms, setMinRooms] = useState('');

  const [listings, setListings] = useState<PropertyRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<PropertyRecord | null>(null);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [showChatPicker, setShowChatPicker] = useState(false);
  const [startingChat, setStartingChat] = useState(false);
  const [supportModalOpen, setSupportModalOpen] = useState(false);

  const loadApproved = useCallback(async () => {
    if (!isConfigured) return;
    setLoading(true);
    try {
      const rows = await fetchApprovedProperties({
        city,
        orientation,
        propertyType,
        minPrice: minPrice ? Number(minPrice) : undefined,
        maxPrice: maxPrice ? Number(maxPrice) : undefined,
        minRooms: minRooms ? Number(minRooms) : undefined,
      });
      setListings(rows);
    } catch (err) {
      console.error('[buyer] failed to load approved properties:', err);
      onError(formatAppError(err, 'Failed to load approved properties'));
    } finally {
      setLoading(false);
    }
  }, [
    isConfigured,
    city,
    orientation,
    propertyType,
    minPrice,
    maxPrice,
    minRooms,
    onError,
  ]);

  useEffect(() => {
    void loadApproved();
  }, [loadApproved]);

  const handleReset = () => {
    setCity('');
    setOrientation('');
    setPropertyType('');
    setMinPrice('');
    setMaxPrice('');
    setMinRooms('');
  };

  const handleCloseDetails = () => {
    setSelected(null);
    setShowChatPicker(false);
  };

  const handleStartChat = async (
    property: PropertyRecord,
    counterpartyId: string,
    counterpartyType: 'broker' | 'owner'
  ) => {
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
      const conv = await startOrGetConversation({
        buyerId: profile.id,
        propertyId: property.id,
        counterpartyId,
        counterpartyType,
      });
      handleCloseDetails();
      onStartConversationSuccess(conv);
    } catch (err) {
      console.error('[buyer] failed to start chat:', err);
      onError(formatAppError(err, 'Failed to start chat'));
    } finally {
      setStartingChat(false);
    }
  };

  const handlePrimaryChatButtonClick = () => {
    if (!selected) return;
    if (selected.broker_id) {
      setShowChatPicker((prev) => !prev);
    } else {
      void handleStartChat(selected, selected.owner_id, 'owner');
    }
  };

  return (
    <div className="space-y-6">
      {/* Glass Filter Bar */}
      <div className="glass-panel p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
            {t.buyer.filterTitle}
          </h3>
          <span className="status-pill border-emerald-400/30 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300">
            {t.buyer.approvedOnlyNote}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <input
            type="text"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder={t.buyer.cityPlaceholder}
            className="glass-input"
          />

          <select
            value={orientation}
            onChange={(e) => setOrientation(e.target.value as Orientation | '')}
            className="glass-input"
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
            className="glass-input"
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

          <input
            type="number"
            min={0}
            value={minPrice}
            onChange={(e) => setMinPrice(e.target.value)}
            placeholder={t.buyer.minPricePlaceholder}
            className="glass-input font-mono tabular-nums"
          />

          <input
            type="number"
            min={0}
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            placeholder={t.buyer.maxPricePlaceholder}
            className="glass-input font-mono tabular-nums"
          />

          <select
            value={minRooms}
            onChange={(e) => setMinRooms(e.target.value)}
            className="glass-input"
          >
            <option value="">{t.buyer.roomsAny}</option>
            <option value="1">1+</option>
            <option value="2">2+</option>
            <option value="3">3+</option>
            <option value="4">4+</option>
            <option value="5">5+</option>
          </select>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleReset}
            className="glass-btn-secondary"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{t.buyer.resetFilters}</span>
          </button>
          <button
            type="button"
            onClick={() => void loadApproved()}
            className="glass-btn-primary"
          >
            <Search className="h-3.5 w-3.5" />
            <span>{t.buyer.applyFilters}</span>
          </button>
        </div>
      </div>

      {/* Approved Listings Grid */}
      {loading ? (
        <div className="glass-panel p-14 text-center text-sm text-slate-500 dark:text-slate-400">
          {t.common.loading}
        </div>
      ) : listings.length === 0 ? (
        <div className="glass-panel flex flex-col items-center justify-center px-6 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/12 text-sky-600 dark:text-sky-300">
            <Building2 className="h-5 w-5" />
          </div>
          <h3 className="mt-4 font-display text-base font-semibold text-slate-900 dark:text-white">
            {t.buyer.emptyTitle}
          </h3>
          <p className="mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
            {!isConfigured ? t.buyer.emptyUnconfigured : t.buyer.emptyReady}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {listings.map((item) => {
            const cover = item.property_images?.[0]?.public_url;
            return (
              <article
                key={item.id}
                onClick={() => {
                  setSelected(item);
                  setActivePhotoIndex(0);
                  setShowChatPicker(false);
                }}
                className="glass-panel group flex cursor-pointer flex-col overflow-hidden hover:-translate-y-0.5 hover:border-teal-400/40"
              >
                <div className="relative aspect-[16/10] overflow-hidden bg-slate-200/40 dark:bg-slate-800/60">
                  {cover ? (
                    <img
                      src={cover}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-slate-400">
                      <Building2 className="h-10 w-10" />
                    </div>
                  )}
                  <span className="status-pill absolute top-3 start-3 border-white/40 bg-slate-950/60 text-white backdrop-blur-md">
                    {ORIENTATION_LABELS_I18N[locale][item.orientation]}
                  </span>
                </div>

                <div className="flex flex-1 flex-col p-5">
                  <p className="font-mono text-lg font-bold tabular-nums text-teal-700 dark:text-teal-300">
                    {formatCurrencyEGP(Number(item.price), locale)}
                  </p>
                  <h4 className="mt-1 line-clamp-1 text-base font-bold text-slate-900 dark:text-white">
                    {item.title}
                  </h4>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {item.city} · {item.district} ·{' '}
                    {PROPERTY_TYPE_LABELS_I18N[locale][item.property_type]}
                  </p>

                  <div className="mt-4 flex items-center gap-3 border-t border-slate-200/60 pt-3 text-xs text-slate-600 dark:border-white/10 dark:text-slate-300">
                    <span className="font-mono tabular-nums">
                      {item.area_sqm} {t.properties.sqm}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {item.rooms} {t.buyer.roomsUnit}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {item.bathrooms} {t.buyer.bathsUnit}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelected(item);
                      setActivePhotoIndex(0);
                      setShowChatPicker(false);
                    }}
                    className="glass-btn-primary mt-4 w-full py-2.5 text-xs"
                  >
                    {t.buyer.viewDetails}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Property Details Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-md">
          <div className="glass-panel-strong max-h-[92vh] w-full max-w-3xl overflow-y-auto p-6">
            {/* Header */}
            <div className="flex items-start justify-between gap-4 border-b border-slate-200/60 pb-4 dark:border-white/10">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="status-pill border-teal-400/30 bg-teal-500/12 text-teal-700 dark:text-teal-300">
                    {PROPERTY_TYPE_LABELS_I18N[locale][selected.property_type]}
                  </span>
                  <span>
                    {selected.city} · {selected.district}
                  </span>
                </div>
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  {selected.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={handleCloseDetails}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/50 dark:hover:bg-white/10"
                aria-label={t.common.close}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Image Gallery */}
            <div className="mt-5 space-y-3">
              <div className="relative aspect-[16/9] overflow-hidden rounded-2xl bg-slate-200/40 dark:bg-slate-800/60">
                {selected.property_images?.[activePhotoIndex]?.public_url ? (
                  <img
                    src={selected.property_images[activePhotoIndex].public_url}
                    alt={selected.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-slate-400">
                    <Building2 className="h-12 w-12" />
                  </div>
                )}
                <span className="status-pill absolute top-3 start-3 border-white/40 bg-slate-950/60 text-white backdrop-blur-md">
                  {ORIENTATION_LABELS_I18N[locale][selected.orientation]}
                </span>
              </div>

              {(selected.property_images?.length ?? 0) > 1 && (
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {selected.property_images?.map((img, idx) => (
                    <button
                      key={img.id}
                      type="button"
                      onClick={() => setActivePhotoIndex(idx)}
                      className={`h-16 w-24 shrink-0 overflow-hidden rounded-lg border-2 ${
                        idx === activePhotoIndex
                          ? 'border-teal-500'
                          : 'border-transparent opacity-70 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={img.public_url}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Price & Payment Terms */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/60 pb-5 dark:border-white/10">
              <div>
                <p className="font-mono text-2xl font-bold tabular-nums text-teal-700 dark:text-teal-300">
                  {formatCurrencyEGP(Number(selected.price), locale)}
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {t.properties.payment}:{' '}
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {PAYMENT_TERMS_LABELS_I18N[locale][selected.payment_terms]}
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                <MapPin className="h-4 w-4 shrink-0 text-teal-600 dark:text-teal-400" />
                <span>
                  {selected.city} / {selected.district} — {selected.full_address}
                </span>
              </div>
            </div>

            {/* Full Specifications Grid */}
            <div className="mt-5 grid grid-cols-2 gap-3 border-b border-slate-200/60 pb-5 dark:border-white/10 sm:grid-cols-3 lg:grid-cols-6">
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
                <div key={spec.label} className="glass-subtle p-3">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {spec.label}
                  </p>
                  <p
                    className={`mt-1 text-sm font-semibold text-slate-900 dark:text-white ${
                      spec.mono ? 'font-mono tabular-nums' : ''
                    }`}
                  >
                    {spec.value}
                  </p>
                </div>
              ))}
            </div>

            {/* Description */}
            {selected.description && (
              <div className="mt-5 space-y-1.5 border-b border-slate-200/60 pb-5 dark:border-white/10">
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {t.properties.description}
                </h3>
                <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                  {selected.description}
                </p>
              </div>
            )}

            {/* Lister / Broker Public Info (Strictly NO private national_id or phone) */}
            <div className="mt-5 space-y-3 border-b border-slate-200/60 pb-5 dark:border-white/10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {t.buyer.listerSectionTitle}
                </h3>
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-300">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {t.buyer.privacyProtectedNote}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="glass-subtle flex items-center gap-3 p-3.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-500/15 text-teal-700 dark:text-teal-300">
                    <User className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {t.buyer.listerOwnerLabel}
                    </p>
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                      {selected.owner?.full_name ?? '—'}
                    </p>
                    {selected.owner?.role && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {ROLE_LABELS_I18N[locale][selected.owner.role]}
                      </p>
                    )}
                  </div>
                </div>

                {selected.broker && (
                  <div className="glass-subtle flex items-center gap-3 p-3.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-700 dark:text-sky-300">
                      <Headphones className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {t.buyer.listerBrokerLabel}
                      </p>
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {selected.broker.full_name}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {ROLE_LABELS_I18N[locale][selected.broker.role]}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Monitoring notice */}
            <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-teal-400/30 bg-teal-500/10 p-3.5 text-xs text-teal-900 dark:text-teal-200">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-600 dark:text-teal-400" />
              <span>{t.buyer.monitoredNotice}</span>
            </div>

            {/* Optional Broker / Owner picker when Button 1 is clicked and broker exists */}
            {showChatPicker && selected.broker_id && (
              <div className="glass-subtle mt-4 space-y-2.5 p-4">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {t.buyer.chatChooseTarget}
                </p>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    disabled={startingChat}
                    onClick={() =>
                      void handleStartChat(selected, selected.broker_id!, 'broker')
                    }
                    className="glass-btn-primary py-2.5 text-xs"
                  >
                    <Headphones className="h-4 w-4" />
                    <span>{t.buyer.chatBroker}</span>
                  </button>
                  <button
                    type="button"
                    disabled={startingChat}
                    onClick={() =>
                      void handleStartChat(selected, selected.owner_id, 'owner')
                    }
                    className="glass-btn-secondary py-2.5 text-xs"
                  >
                    <MessageSquare className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                    <span>{t.buyer.chatOwner}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Two Distinct, Clearly Separated Action Buttons */}
            <div className="mt-6 grid grid-cols-1 gap-3 border-t border-slate-200/60 pt-5 dark:border-white/10 sm:grid-cols-2">
              {/* Button 1 — Monitored Property Chat */}
              <button
                type="button"
                disabled={startingChat}
                onClick={handlePrimaryChatButtonClick}
                className="glass-btn-primary w-full py-3.5 text-sm"
              >
                <MessageSquare className="h-4 w-4 shrink-0" />
                <span>{t.buyer.chatActionBtn}</span>
              </button>

              {/* Button 2 — Separate Support Ticket Inquiry */}
              <button
                type="button"
                onClick={() => setSupportModalOpen(true)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-indigo-400/45 bg-indigo-500/12 px-4 py-3.5 text-sm font-semibold text-indigo-700 backdrop-blur-md transition-all hover:bg-indigo-500/20 dark:text-indigo-200"
              >
                <LifeBuoy className="h-4 w-4 shrink-0" />
                <span>{t.buyer.contactSupportBtn}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dedicated Support Ticket Modal (Separate from property chat) */}
      <SupportTicketModal
        open={supportModalOpen}
        property={selected}
        profile={profile}
        isConfigured={isConfigured}
        onClose={() => setSupportModalOpen(false)}
        onRequireAuth={onRequireAuth}
        onError={onError}
      />
    </div>
  );
}
