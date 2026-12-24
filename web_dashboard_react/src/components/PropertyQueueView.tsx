import { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Check,
  Eye,
  Flag,
  ImageOff,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DashboardSection,
  PropertyRecord,
  PropertyStatus,
  UserPrivateDetails,
} from '../types/database';
import { usePreferences } from '../contexts/AppPreferencesContext';
import {
  FINISHING_LABELS_I18N,
  getDict,
  ORIENTATION_LABELS_I18N,
  PAYMENT_TERMS_LABELS_I18N,
  PROPERTY_STATUS_LABELS_I18N,
  PROPERTY_TYPE_LABELS_I18N,
} from '../lib/i18n';
import {
  formatCurrencyEGP,
  formatDateTimeLocalized,
} from '../lib/formatters';
import { formatAppError } from '../lib/normalizers';
import { fetchOwnerPrivateDetails } from '../services/dashboardService';

interface PropertyQueueViewProps {
  properties: PropertyRecord[];
  isConfigured: boolean;
  isAdmin: boolean;
  adminId: string | null;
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
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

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
    setConfirmDelete(false);
  }, [selected?.id, selected?.images_checked_no_phone, selected?.rejection_reason]);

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

  const handleDelete = async () => {
    if (!selected || !onDelete || deleting) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setDeleting(true);
    try {
      await onDelete(selected.id);
      setConfirmDelete(false);
      setSelectedId(null);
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
                    ? 'bg-gradient-to-l from-teal-600 to-emerald-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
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
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {t.properties.hint}
        </p>
      </div>

      {filtered.length === 0 ? (
        <div className="glass-panel flex flex-col items-center justify-center px-6 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-500/12 text-teal-600 dark:text-teal-300">
            <Building2 className="h-5 w-5" />
          </div>
          <h2 className="mt-4 font-display text-base font-semibold text-slate-900 dark:text-white">
            {t.properties.emptyTitle}
          </h2>
          <p className="mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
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
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* Listings column */}
          <div className="glass-panel overflow-hidden xl:col-span-4">
            <ul className="divide-y divide-slate-200/60 dark:divide-white/10">
              {filtered.map((item) => {
                const isSelected = selected?.id === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className={`block w-full px-5 py-4 text-start transition-colors ${
                        isSelected
                          ? 'bg-teal-500/12 dark:bg-teal-400/12'
                          : 'hover:bg-white/45 dark:hover:bg-white/5'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className={`status-pill ${getStatusPillClass(item.status)}`}>
                          {PROPERTY_STATUS_LABELS_I18N[locale][item.status]}
                        </span>
                        <span className="tabular-nums text-slate-500 dark:text-slate-400">
                          {item.property_images?.length ?? 0} {t.properties.photos}
                        </span>
                      </div>
                      <h3 className="mt-2 line-clamp-1 text-sm font-semibold text-slate-900 dark:text-white">
                        {item.title}
                      </h3>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {item.city} · {item.district} ·{' '}
                        {ORIENTATION_LABELS_I18N[locale][item.orientation]}
                      </p>
                      <p className="mt-2 font-mono text-sm font-semibold tabular-nums text-teal-700 dark:text-teal-300">
                        {formatCurrencyEGP(Number(item.price), locale)}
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
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200/60 pb-5 dark:border-white/10">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className={`status-pill ${getStatusPillClass(selected.status)}`}>
                      {PROPERTY_STATUS_LABELS_I18N[locale][selected.status]}
                    </span>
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
                  <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                    {selected.title}
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    {selected.full_address}
                  </p>
                </div>
                <div className="text-end">
                  <p className="font-mono text-xl font-bold tabular-nums text-teal-700 dark:text-teal-300">
                    {formatCurrencyEGP(Number(selected.price), locale)}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {PAYMENT_TERMS_LABELS_I18N[locale][selected.payment_terms]}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 border-b border-slate-200/60 pb-5 dark:border-white/10 sm:grid-cols-6">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t.properties.area}
                  </p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-white">
                    {selected.area_sqm} {t.properties.sqm}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t.properties.rooms}
                  </p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-white">
                    {selected.rooms}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t.properties.bathrooms}
                  </p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-white">
                    {selected.bathrooms}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t.properties.floor}
                  </p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-white">
                    {selected.floor_number}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t.properties.orientation}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                    {ORIENTATION_LABELS_I18N[locale][selected.orientation]}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t.properties.finishing}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                    {FINISHING_LABELS_I18N[locale][selected.finishing_status]}
                  </p>
                </div>
              </div>

              {/* Images Inspection */}
              <div className="space-y-3 border-b border-slate-200/60 pb-5 dark:border-white/10">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {t.properties.imagesCheckTitle}
                  </h3>
                  <span className="status-pill border-amber-400/30 bg-amber-500/12 text-amber-700 dark:text-amber-300">
                    {t.properties.imagesCheckBadge}
                  </span>
                </div>

                {(selected.property_images?.length ?? 0) === 0 ? (
                  <p className="glass-subtle px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    {t.properties.noPhotos}
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {selected.property_images?.map((img) => {
                      const flagged = Boolean(img.is_flagged_for_review);
                      return (
                        <div
                          key={img.id}
                          className={`group relative aspect-[4/3] overflow-hidden rounded-xl border bg-slate-200/40 dark:bg-slate-800/50 ${
                            flagged
                              ? 'border-amber-500 ring-2 ring-amber-500/35'
                              : 'border-white/40 dark:border-white/10'
                          }`}
                        >
                          <a
                            href={img.public_url}
                            target="_blank"
                            rel="noreferrer"
                            className="block h-full w-full"
                          >
                            {brokenImages[img.id] ? (
                              <div className="flex h-full flex-col items-center justify-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                                <ImageOff className="h-5 w-5" />
                                <span>Image unavailable</span>
                              </div>
                            ) : (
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
                            )}
                          </a>
                          {flagged && (
                            <span className="absolute top-2 start-2 inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-slate-950 shadow-sm">
                              <Flag className="h-3 w-3" />
                              {t.properties.flaggedImageBadge}
                            </span>
                          )}
                          {isAdmin && onToggleImageFlag && (
                            <button
                              type="button"
                              onClick={() => void onToggleImageFlag(img.id, !flagged)}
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

              {/* Owner Private Details */}
              <div className="space-y-3 border-b border-slate-200/60 pb-5 dark:border-white/10">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {t.properties.privateTitle}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {t.properties.ownerLabel}: {selected.owner?.full_name ?? '—'} ·{' '}
                      {selected.owner?.email ?? '—'}
                    </p>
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
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {t.properties.nationalId}
                      </p>
                      <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-white">
                        {privateDetails.national_id}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {t.properties.phone}
                      </p>
                      <p
                        dir="ltr"
                        className="mt-1 text-start font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-white"
                      >
                        {privateDetails.phone}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Controls */}
              <div className="space-y-4">
                <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={noPhoneConfirmed}
                    onChange={(e) => setNoPhoneConfirmed(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                  />
                  <span>{t.properties.confirmNoPhone}</span>
                </label>

                <div className="space-y-1.5">
                  <label
                    htmlFor="rejection-reason"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300"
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
                  {isAdmin && onDelete && (
                    <div className="ms-auto flex items-center gap-2">
                      {confirmDelete && (
                        <button
                          type="button"
                          disabled={deleting}
                          onClick={() => setConfirmDelete(false)}
                          className="glass-btn-secondary px-3 py-2 text-xs whitespace-nowrap"
                        >
                          {t.common.cancel}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={submitting || deleting}
                        onClick={() => void handleDelete()}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2.5 text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap ${
                          confirmDelete
                            ? 'border-red-600 bg-red-600 text-white hover:bg-red-700'
                            : 'border-slate-300/70 bg-white/40 text-slate-700 hover:border-red-400/60 hover:bg-red-500/10 hover:text-red-700 dark:border-white/15 dark:bg-slate-800/40 dark:text-slate-300 dark:hover:text-red-300'
                        }`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>
                          {confirmDelete
                            ? t.properties.deleteConfirm
                            : t.properties.deleteBtn}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
