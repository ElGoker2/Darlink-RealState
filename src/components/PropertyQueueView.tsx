import { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Check,
  Eye,
  FileCheck2,
  Flag,
  ImageOff,
  Maximize2,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DashboardSection,
  PropertyImage,
  PropertyRecord,
  PropertyStatus,
  UserPrivateDetails,
} from '../types/database';
import { usePreferences } from '../contexts/AppPreferencesContext';
import {
  FINISHING_LABELS_I18N,
  getDict,
  ORIENTATION_LABELS_I18N,
  PROPERTY_STATUS_LABELS_I18N,
  PROPERTY_TYPE_LABELS_I18N,
} from '../lib/i18n';
import {
  formatCurrencyEGP,
  formatDateTimeLocalized,
} from '../lib/formatters';
import { formatAppError } from '../lib/normalizers';
import {
  getPaymentOrRentLabel,
  OFFER_TYPE_LABELS,
  RENT_PERIOD_SHORT_LABELS,
  resolvePropertyOfferType,
  resolveRentPeriod,
} from '../lib/offerTerms';
import { fetchOwnerPrivateDetails } from '../services/dashboardService';
import { ImageLightboxModal } from './ImageLightboxModal';

interface PropertyQueueViewProps {
  properties: PropertyRecord[];
  isConfigured: boolean;
  isAdmin: boolean;
  adminId: string | null;
  focusedPropertyId?: string | null;
  onClearFocus?: () => void;
  onReview: (params: {
    propertyId: string;
    adminId: string;
    decision: 'approved' | 'rejected';
    rejectionReason?: string;
    imagesCheckedNoPhone: boolean;
  }) => Promise<void>;
  onDelete?: (propertyId: string) => Promise<void>;
  onToggleImageFlag?: (imageId: string, flagged: boolean) => Promise<void>;
  onNavigate: (section: DashboardSection) => void;
}

export function PropertyQueueView({
  properties,
  isConfigured,
  isAdmin,
  adminId,
  focusedPropertyId,
  onClearFocus,
  onReview,
  onDelete,
  onToggleImageFlag,
  onNavigate,
}: PropertyQueueViewProps) {
  const { locale } = usePreferences();
  const t = getDict(locale);

  const [statusFilter, setStatusFilter] = useState<PropertyStatus | 'all'>(
    'pending_review'
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [privateDetails, setPrivateDetails] =
    useState<UserPrivateDetails | null>(null);
  const [privateLoading, setPrivateLoading] = useState(false);
  const [privateError, setPrivateError] = useState<string | null>(null);
  const [noPhoneConfirmed, setNoPhoneConfirmed] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [lightboxState, setLightboxState] = useState<{
    images: PropertyImage[];
    activeIndex: number;
    title: string;
  } | null>(null);

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return properties;
    return properties.filter((p) => p.status === statusFilter);
  }, [properties, statusFilter]);

  const selected = useMemo(
    () => filtered.find((p) => p.id === selectedId) ?? filtered[0] ?? null,
    [filtered, selectedId]
  );

  useEffect(() => {
    setNoPhoneConfirmed(selected?.images_checked_no_phone ?? false);
    setRejectionReason(selected?.rejection_reason ?? '');
    setPrivateDetails(null);
    setPrivateError(null);
    setDeleteModalOpen(false);
  }, [selected?.id, selected?.images_checked_no_phone, selected?.rejection_reason]);

  useEffect(() => {
    if (!focusedPropertyId) return;
    const match = properties.find((p) => p.id === focusedPropertyId);
    if (match) {
      setStatusFilter(match.status);
      setSelectedId(match.id);
    } else if (properties.length > 0) {
      setStatusFilter('all');
    }
    onClearFocus?.();
  }, [focusedPropertyId, properties, onClearFocus]);

  useEffect(() => {
    if (!deleteModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting) {
        setDeleteModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [deleteModalOpen, deleting]);

  const handleLoadPrivateDetails = async () => {
    if (!selected) return;
    setPrivateLoading(true);
    setPrivateError(null);
    try {
      const details = await fetchOwnerPrivateDetails(selected.owner_id);
      setPrivateDetails(details);
      if (!details) setPrivateError(t.properties.noPrivateDetails);
    } catch (err) {
      console.error('[admin] fetch owner private details failed:', err);
      setPrivateError(formatAppError(err, t.properties.noPrivateDetails));
    } finally {
      setPrivateLoading(false);
    }
  };

  const handleDecision = async (decision: 'approved' | 'rejected') => {
    if (!selected || !adminId) return;
    setSubmitting(true);
    try {
      await onReview({
        propertyId: selected.id,
        adminId,
        decision,
        rejectionReason: decision === 'rejected' ? rejectionReason : undefined,
        imagesCheckedNoPhone: noPhoneConfirmed,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!selected || !onDelete || deleting) return;
    setDeleting(true);
    try {
      await onDelete(selected.id);
      setDeleteModalOpen(false);
      setSelectedId(null);
    } catch {
      // Parent handler reports the error toast cleanly
    } finally {
      setDeleting(false);
    }
  };

  const statusTabs: Array<{ id: PropertyStatus | 'all'; label: string }> = [
    { id: 'pending_review', label: t.properties.tabs.pending_review },
    { id: 'approved', label: t.properties.tabs.approved },
    { id: 'rejected', label: t.properties.tabs.rejected },
    { id: 'all', label: t.properties.tabs.all },
  ];

  const getStatusPillClass = (status: PropertyStatus) => {
    if (status === 'approved') {
      return 'border-emerald-400/30 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300';
    }
    if (status === 'rejected') {
      return 'border-red-400/30 bg-red-500/12 text-red-700 dark:text-red-300';
    }
    return 'border-amber-400/30 bg-amber-500/12 text-amber-700 dark:text-amber-300';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="glass-subtle flex flex-wrap items-center gap-1 p-1">
          {statusTabs.map((tab) => {
            const count =
              tab.id === 'all'
                ? properties.length
                : properties.filter((p) => p.status === tab.id).length;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition-all whitespace-nowrap ${
                  statusFilter === tab.id
                    ? 'nav-pill-active'
                    : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-mono text-[11px] tabular-nums opacity-75">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
        <p className="text-xs text-[var(--color-text-secondary)]">
          {t.properties.hint}
        </p>
      </div>

      {filtered.length === 0 ? (
        <div className="glass-panel flex flex-col items-center justify-center px-6 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--color-surface-tint)] text-[var(--color-primary)]">
            <Building2 className="h-5 w-5" />
          </div>
          <h2 className="mt-4 font-display text-base font-semibold text-[var(--color-text-primary)]">
            {t.properties.emptyTitle}
          </h2>
          <p className="mt-1.5 max-w-md text-sm text-[var(--color-text-secondary)]">
            {!isConfigured
              ? t.properties.emptyUnconfigured
              : t.properties.emptyReady}
          </p>
          {!isConfigured && (
            <button
              type="button"
              onClick={() => onNavigate('setup')}
              className="glass-btn-primary mt-5"
            >
              {t.common.openSetup}
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 xl:items-start">
          {/* Listings column */}
          <div className="glass-panel max-h-[360px] overflow-y-auto xl:col-span-4 xl:max-h-[calc(100vh-220px)]">
            <ul className="divide-y divide-[var(--color-border-subtle)]">
              {filtered.map((item) => {
                const isSelected = selected?.id === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className={`block w-full px-5 py-4 text-start transition-colors ${
                        isSelected
                          ? 'bg-[var(--color-surface-tint)]'
                          : 'hover:bg-[var(--color-surface-tint)]/55'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className={`status-pill ${getStatusPillClass(item.status)}`}>
                          {PROPERTY_STATUS_LABELS_I18N[locale][item.status]}
                        </span>
                        <span className="tabular-nums text-[var(--color-text-muted)]">
                          {item.property_images?.length ?? 0} {t.properties.photos}
                          {(item.deed_images?.length ?? 0) > 0 && (
                            <> · {item.deed_images?.length} {t.properties.deedDocsCountLabel}</>
                          )}
                        </span>
                      </div>
                      <h3 className="mt-2 line-clamp-1 text-sm font-semibold text-[var(--color-text-primary)]">
                        {item.title}
                      </h3>
                      <p className="mt-1 text-xs text-[var(--color-text-secondary)]">
                        {OFFER_TYPE_LABELS[locale][resolvePropertyOfferType(item)]} ·{' '}
                        {item.city} · {item.district} ·{' '}
                        {ORIENTATION_LABELS_I18N[locale][item.orientation]}
                      </p>
                      <p className="mt-2 font-mono text-sm font-semibold tabular-nums text-[var(--color-primary)] dark:text-[#93C5FD]">
                        {formatCurrencyEGP(Number(item.price), locale)}
                        {resolvePropertyOfferType(item) === 'rent' && (
                          <span className="ms-1 text-[11px] font-medium text-[var(--color-text-secondary)]">
                            {RENT_PERIOD_SHORT_LABELS[locale][resolveRentPeriod(item)]}
                          </span>
                        )}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Inspection panel */}
          {selected && (
            <div className="glass-panel space-y-6 p-6 xl:col-span-8">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#DCE7F5]/85 pb-5 dark:border-white/10">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#3A5780] dark:text-slate-400">
                    <span className={`status-pill ${getStatusPillClass(selected.status)}`}>
                      {PROPERTY_STATUS_LABELS_I18N[locale][selected.status]}
                    </span>
                    <span className="font-semibold text-[#1D56A3] dark:text-[#BFDBFE]">
                      {OFFER_TYPE_LABELS[locale][resolvePropertyOfferType(selected)]}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{PROPERTY_TYPE_LABELS_I18N[locale][selected.property_type]}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {selected.city} / {selected.district}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {formatDateTimeLocalized(selected.created_at, locale)}
                    </span>
                  </div>
                  <h2 className="font-display text-xl font-bold text-[#0F2D5C] dark:text-white">
                    {selected.title}
                  </h2>
                  <p className="text-sm text-[#3A5780] dark:text-slate-300">
                    {selected.full_address}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-2.5 text-end">
                  <div>
                    <p className="font-mono text-xl font-bold tabular-nums text-[var(--color-primary)] dark:text-[#93C5FD]">
                      {formatCurrencyEGP(Number(selected.price), locale)}
                      {resolvePropertyOfferType(selected) === 'rent' && (
                        <span className="ms-1 text-xs font-semibold text-[#3A5780] dark:text-slate-400">
                          {RENT_PERIOD_SHORT_LABELS[locale][resolveRentPeriod(selected)]}
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--color-text-secondary)]">
                      {getPaymentOrRentLabel(selected, locale)}
                    </p>
                  </div>
                  {isAdmin && onDelete && (
                    <button
                      type="button"
                      disabled={submitting || deleting}
                      onClick={() => setDeleteModalOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-red-300/90 bg-red-50 px-3.5 py-1.5 text-xs font-semibold text-red-700 transition-colors hover:border-red-400 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-red-400/35 dark:bg-red-500/15 dark:text-red-300 dark:hover:bg-red-500/25 whitespace-nowrap"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{t.properties.deleteBtn}</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 border-b border-[#DCE7F5]/85 pb-5 dark:border-white/10 sm:grid-cols-6">
                <div>
                  <p className="text-xs text-[#3A5780] dark:text-slate-400">
                    {t.properties.area}
                  </p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#0F2D5C] dark:text-white">
                    {selected.area_sqm} {t.properties.sqm}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#3A5780] dark:text-slate-400">
                    {t.properties.rooms}
                  </p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#0F2D5C] dark:text-white">
                    {selected.rooms}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#3A5780] dark:text-slate-400">
                    {t.properties.bathrooms}
                  </p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#0F2D5C] dark:text-white">
                    {selected.bathrooms}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#3A5780] dark:text-slate-400">
                    {t.properties.floor}
                  </p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#0F2D5C] dark:text-white">
                    {selected.floor_number}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#3A5780] dark:text-slate-400">
                    {t.properties.orientation}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-[#0F2D5C] dark:text-white">
                    {ORIENTATION_LABELS_I18N[locale][selected.orientation]}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#3A5780] dark:text-slate-400">
                    {t.properties.finishing}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-[#0F2D5C] dark:text-white">
                    {FINISHING_LABELS_I18N[locale][selected.finishing_status]}
                  </p>
                </div>
              </div>

              {/* Images Inspection */}
              <div className="space-y-3 border-b border-[#DCE7F5]/85 pb-5 dark:border-white/10">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#0F2D5C] dark:text-white">
                    {t.properties.imagesCheckTitle}
                  </h3>
                  <span className="status-pill border-amber-400/30 bg-amber-500/12 text-amber-700 dark:text-amber-300">
                    {t.properties.imagesCheckBadge}
                  </span>
                </div>

                {(selected.property_images?.length ?? 0) === 0 ? (
                  <p className="glass-subtle px-4 py-6 text-center text-xs text-[#3A5780] dark:text-slate-400">
                    {t.properties.noPhotos}
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {selected.property_images?.map((img, idx) => {
                      const flagged = Boolean(img.is_flagged_for_review);
                      return (
                        <div
                          key={img.id}
                          className={`group relative aspect-[4/3] overflow-hidden rounded-xl border bg-[#EBF2FA]/70 dark:bg-slate-800/50 ${
                            flagged
                              ? 'border-amber-500 ring-2 ring-amber-500/35'
                              : 'border-white/40 dark:border-white/10'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (!brokenImages[img.id] && selected.property_images?.length) {
                                setLightboxState({
                                  images: selected.property_images,
                                  activeIndex: idx,
                                  title: selected.title,
                                });
                              }
                            }}
                            title={t.buyer.clickToEnlarge}
                            className="block h-full w-full cursor-zoom-in"
                          >
                            {brokenImages[img.id] ? (
                              <div className="flex h-full flex-col items-center justify-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                                <ImageOff className="h-5 w-5" />
                                <span>Image unavailable</span>
                              </div>
                            ) : (
                              <>
                                <img
                                  src={img.public_url}
                                  alt={selected.title}
                                  referrerPolicy="no-referrer"
                                  onError={() =>
                                    setBrokenImages((prev) => ({
                                      ...prev,
                                      [img.id]: true,
                                    }))
                                  }
                                  className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                                />
                                <span className="pointer-events-none absolute top-2 end-2 flex h-7 w-7 items-center justify-center rounded-lg bg-slate-950/65 text-white opacity-0 transition-opacity group-hover:opacity-100">
                                  <Maximize2 className="h-3.5 w-3.5" />
                                </span>
                              </>
                            )}
                          </button>
                          {flagged && (
                            <span className="absolute top-2 start-2 inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-slate-950 shadow-sm">
                              <Flag className="h-3 w-3" />
                              {t.properties.flaggedImageBadge}
                            </span>
                          )}
                          {isAdmin && onToggleImageFlag && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void onToggleImageFlag(img.id, !flagged);
                              }}
                              className={`absolute bottom-2 end-2 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold backdrop-blur-md transition-colors ${
                                flagged
                                  ? 'bg-slate-950/75 text-white hover:bg-emerald-600'
                                  : 'bg-slate-950/65 text-white hover:bg-amber-500 hover:text-slate-950'
                              }`}
                            >
                              <Flag className="h-3 w-3" />
                              <span>
                                {flagged
                                  ? t.properties.unflagImageAction
                                  : t.properties.flagImageAction}
                              </span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Admin-Only Ownership & Deed Verification Documents (Hidden from Buyers) */}
              {resolvePropertyOfferType(selected) !== 'rent' && (
                <div className="space-y-3 border-b border-[#DCE7F5]/85 pb-5 dark:border-white/10">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-[#0F2D5C] dark:text-white">
                      <FileCheck2 className="h-4 w-4 text-[var(--color-primary)] dark:text-[#93C5FD]" />
                      <span>{t.properties.deedDocsTitle}</span>
                    </h3>
                    <span className="status-pill border-emerald-400/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300">
                      {t.properties.deedDocsBadge}
                    </span>
                  </div>

                  {(selected.deed_images?.length ?? 0) === 0 ? (
                    <p className="glass-subtle px-4 py-5 text-center text-xs text-[#3A5780] dark:text-slate-400">
                      {t.properties.noDeedDocs}
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      {selected.deed_images?.map((docImg, docIdx) => (
                        <div
                          key={docImg.id}
                          className="group relative aspect-[4/3] overflow-hidden rounded-xl border border-emerald-400/35 bg-[#EBF2FA]/70 dark:bg-slate-800/50"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (!brokenImages[docImg.id] && selected.deed_images?.length) {
                                setLightboxState({
                                  images: selected.deed_images,
                                  activeIndex: docIdx,
                                  title: `${selected.title} — ${t.properties.deedDocsTitle}`,
                                });
                              }
                            }}
                            title={t.buyer.clickToEnlarge}
                            className="block h-full w-full cursor-zoom-in"
                          >
                            {brokenImages[docImg.id] ? (
                              <div className="flex h-full flex-col items-center justify-center gap-1 text-xs text-[#3A5780] dark:text-slate-400">
                                <ImageOff className="h-5 w-5" />
                                <span>Document unavailable</span>
                              </div>
                            ) : (
                              <>
                                <img
                                  src={docImg.public_url}
                                  alt={`${selected.title} deed scan`}
                                  referrerPolicy="no-referrer"
                                  onError={() =>
                                    setBrokenImages((prev) => ({
                                      ...prev,
                                      [docImg.id]: true,
                                    }))
                                  }
                                  className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                                />
                                <span className="pointer-events-none absolute top-2 end-2 flex h-7 w-7 items-center justify-center rounded-lg bg-slate-950/65 text-white opacity-0 transition-opacity group-hover:opacity-100">
                                  <Maximize2 className="h-3.5 w-3.5" />
                                </span>
                              </>
                            )}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Owner Private Details */}
              <div className="space-y-3 border-b border-[#DCE7F5]/85 pb-5 dark:border-white/10">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-[#0F2D5C] dark:text-white">
                      {t.properties.privateTitle}
                    </h3>
                    {selected.owner ? (
                      <p className="text-xs text-[#3A5780] dark:text-slate-400">
                        {t.properties.ownerLabel}: {selected.owner.full_name} ·{' '}
                        {selected.owner.email ?? '—'}
                      </p>
                    ) : (
                      <p className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/12 px-2.5 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-200">
                        <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                        <span>{t.properties.orphanedOwnerBadge}</span>
                      </p>
                    )}
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => void handleLoadPrivateDetails()}
                      disabled={privateLoading}
                      className="glass-btn-secondary py-1.5 text-xs whitespace-nowrap"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>
                        {privateLoading
                          ? t.properties.loadingPrivate
                          : t.properties.revealPrivate}
                      </span>
                    </button>
                  )}
                </div>

                {privateError && (
                  <div className="flex items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-500/12 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
                    <ShieldAlert className="h-4 w-4 shrink-0" />
                    <span>{privateError}</span>
                  </div>
                )}

                {privateDetails && (
                  <div className="glass-subtle grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
                    <div>
                      <p className="text-xs text-[#3A5780] dark:text-slate-400">
                        {t.properties.nationalId}
                      </p>
                      <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#0F2D5C] dark:text-white">
                        {privateDetails.national_id}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[#3A5780] dark:text-slate-400">
                        {t.properties.phone}
                      </p>
                      <p
                        dir="ltr"
                        className="mt-1 text-start font-mono text-sm font-semibold tabular-nums text-[#0F2D5C] dark:text-white"
                      >
                        {privateDetails.phone}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Controls */}
              <div className="space-y-4">
                <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-[#0F2D5C] dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={noPhoneConfirmed}
                    onChange={(e) => setNoPhoneConfirmed(e.target.checked)}
                    className="h-4 w-4 rounded border-[var(--color-border-subtle)] accent-[#0F2D5C] text-[var(--color-primary)] focus:ring-[#1D56A3]"
                  />
                  <span>{t.properties.confirmNoPhone}</span>
                </label>

                <div className="space-y-1.5">
                  <label
                    htmlFor="rejection-reason"
                    className="block text-xs font-semibold text-[#0F2D5C] dark:text-slate-300"
                  >
                    {t.properties.rejectionReasonLabel}
                  </label>
                  <textarea
                    id="rejection-reason"
                    rows={2}
                    value={rejectionReason}
                    onChange={(e) => setRejectionReason(e.target.value)}
                    placeholder={t.properties.rejectionReasonPlaceholder}
                    className="glass-input"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={!isAdmin || submitting || deleting || !noPhoneConfirmed}
                    onClick={() => void handleDecision('approved')}
                    className="glass-btn-primary px-5 py-2.5 text-sm whitespace-nowrap"
                  >
                    <Check className="h-4 w-4" />
                    <span>{t.properties.approveBtn}</span>
                  </button>
                  <button
                    type="button"
                    disabled={!isAdmin || submitting || deleting}
                    onClick={() => void handleDecision('rejected')}
                    className="inline-flex items-center gap-2 rounded-xl border border-red-400/40 bg-red-500/10 px-5 py-2.5 text-sm font-medium text-red-700 transition-colors hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-300 whitespace-nowrap"
                  >
                    <X className="h-4 w-4" />
                    <span>{t.properties.rejectBtn}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {deleteModalOpen && selected && isAdmin && onDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-delete-property-title"
          onClick={() => {
            if (!deleting) setDeleteModalOpen(false);
          }}
        >
          <div
            className="glass-panel w-full max-w-md space-y-4 p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-red-300 bg-red-50 text-red-600 dark:border-red-400/35 dark:bg-red-500/15 dark:text-red-300">
                <Trash2 className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <h3
                  id="admin-delete-property-title"
                  className="font-display text-base font-bold text-[#0F2D5C] dark:text-white"
                >
                  {t.properties.deleteModalTitle}
                </h3>
                <p className="truncate text-xs font-semibold text-[#1D56A3] dark:text-sky-300">
                  {selected.title}
                </p>
              </div>
            </div>
            <p className="text-sm leading-relaxed text-[#3A5780] dark:text-slate-300">
              {t.properties.deleteModalDesc}
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteModalOpen(false)}
                className="glass-btn-secondary px-4 py-2 text-xs font-semibold whitespace-nowrap disabled:opacity-50"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{t.properties.deleteConfirm}</span>
              </button>
            </div>
          </div>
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
