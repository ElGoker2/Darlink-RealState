import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  Building2,
  Flag,
  ImagePlus,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type {
  FinishingStatus,
  Orientation,
  PaymentTerms,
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
  PROPERTY_STATUS_LABELS_I18N,
  PROPERTY_TYPE_LABELS_I18N,
} from '../../lib/i18n';
import { formatCurrencyEGP, formatDateTimeLocalized } from '../../lib/formatters';
import { formatAppError } from '../../lib/normalizers';
import {
  fetchMyPrivateDetails,
  fetchMySubmittedProperties,
  saveMyPrivateDetails,
  submitPropertyWithImages,
} from '../../services/userPortalService';

interface SellerPortalViewProps {
  profile: Profile | null;
  isConfigured: boolean;
  onProfileUpdated?: (patch: Partial<Profile>) => void;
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

export function SellerPortalView({
  profile,
  isConfigured,
  onProfileUpdated,
  onRequireAuth,
  onError,
  onSuccess,
}: SellerPortalViewProps) {
  const { locale } = usePreferences();
  const t = getDict(locale);

  const [subTab, setSubTab] = useState<'submit' | 'listings'>('submit');
  const [myListings, setMyListings] = useState<PropertyRecord[]>([]);
  const [loadingListings, setLoadingListings] = useState(false);

  // Private details
  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [nationalId, setNationalId] = useState('');
  const [phone, setPhone] = useState('');
  const [savingPrivate, setSavingPrivate] = useState(false);

  // Listing fields
  const [title, setTitle] = useState('');
  const [propertyType, setPropertyType] = useState<PropertyType>('apartment');
  const [price, setPrice] = useState('');
  const [paymentTerms, setPaymentTerms] = useState<PaymentTerms>('cash');
  const [areaSqm, setAreaSqm] = useState('');
  const [rooms, setRooms] = useState('3');
  const [bathrooms, setBathrooms] = useState('2');
  const [floorNumber, setFloorNumber] = useState('1');
  const [finishingStatus, setFinishingStatus] =
    useState<FinishingStatus>('super_lux');
  const [orientation, setOrientation] = useState<Orientation>('بحري');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [fullAddress, setFullAddress] = useState('');
  const [description, setDescription] = useState('');

  // Multi-image upload
  const [files, setFiles] = useState<File[]>([]);
  const [flaggedIndexes, setFlaggedIndexes] = useState<Set<number>>(new Set());
  const [previews, setPreviews] = useState<string[]>([]);
  const [confirmedNoPhone, setConfirmedNoPhone] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const isBanned = Boolean(profile?.is_banned);
  const isBuyerOnly = profile?.role === 'buyer';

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
    if (!profile?.id || !isConfigured) return;

    fetchMyPrivateDetails(profile.id)
      .then((details) => {
        if (details) {
          setNationalId(details.national_id);
          setPhone(details.phone);
          if (details.full_name) {
            setFullName(details.full_name);
          }
        }
      })
      .catch((err) => {
        console.error('[seller] failed to load private details', err);
      });

    setLoadingListings(true);
    fetchMySubmittedProperties(profile.id)
      .then(setMyListings)
      .catch((err) => {
        console.error('[seller] failed to load listings', err);
        onError(formatAppError(err, 'Failed to load listings'));
      })
      .finally(() => setLoadingListings(false));
  }, [profile?.id, isConfigured, onError]);

  const handleSavePrivate = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile) {
      onRequireAuth();
      return;
    }
    setSavingPrivate(true);
    try {
      await saveMyPrivateDetails({
        userId: profile.id,
        fullName,
        nationalId,
        phone,
      });
      if (fullName.trim() && fullName.trim() !== profile.full_name) {
        onProfileUpdated?.({ full_name: fullName.trim() });
      }
      onSuccess(t.seller.privateSaved);
    } catch (err) {
      console.error('[seller] save private details failed:', err);
      onError(formatAppError(err, 'Failed to save private details'));
    } finally {
      setSavingPrivate(false);
    }
  };

  const handleFilePick = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    if (picked.length > 0) {
      setFiles((prev) => [...prev, ...picked]);
    }
    e.target.value = '';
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

    setSubmitting(true);
    try {
      if (nationalId.trim().length >= 8 && phone.trim().length >= 8) {
        await saveMyPrivateDetails({
          userId: profile.id,
          fullName,
          nationalId,
          phone,
        });
        if (fullName.trim() && fullName.trim() !== profile.full_name) {
          onProfileUpdated?.({ full_name: fullName.trim() });
        }
      }

      await submitPropertyWithImages({
        ownerId: profile.id,
        title,
        description,
        propertyType,
        price: Number(price),
        paymentTerms,
        areaSqm: Number(areaSqm),
        rooms: Number(rooms),
        bathrooms: Number(bathrooms),
        floorNumber: Number(floorNumber),
        finishingStatus,
        city,
        district,
        fullAddress,
        orientation,
        files,
        flaggedFileIndexes: flaggedIndexes,
      });

      onSuccess(t.seller.submitSuccess);
      setTitle('');
      setDescription('');
      setPrice('');
      setAreaSqm('');
      setCity('');
      setDistrict('');
      setFullAddress('');
      setFiles([]);
      setFlaggedIndexes(new Set());
      setConfirmedNoPhone(false);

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

  if (isBuyerOnly) {
    return (
      <div className="glass-panel flex flex-col items-center justify-center px-6 py-16 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/12 text-amber-600 dark:text-amber-300">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <h3 className="mt-4 font-display text-base font-bold text-slate-900 dark:text-white">
          {t.seller.restrictedTitle}
        </h3>
        <p className="mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
          {t.seller.restrictedDesc}
        </p>
      </div>
    );
  }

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
                ? 'bg-gradient-to-l from-teal-600 to-emerald-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            {t.seller.subtabSubmit}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('listings')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-all whitespace-nowrap ${
              subTab === 'listings'
                ? 'bg-gradient-to-l from-teal-600 to-emerald-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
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
        <div className="space-y-6">
          {/* Private Details Glass Card */}
          <form onSubmit={handleSavePrivate} className="glass-panel p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-white">
                  <ShieldCheck className="h-4.5 w-4.5 text-teal-600 dark:text-teal-400" />
                  <span>{t.seller.privateSectionTitle}</span>
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {t.seller.privateSectionDesc}
                </p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.auth.fullName}
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="glass-input"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.properties.nationalId}
                </label>
                <input
                  type="text"
                  required
                  value={nationalId}
                  onChange={(e) => setNationalId(e.target.value)}
                  className="glass-input font-mono tabular-nums"
                  placeholder="29901011234567"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.properties.phone}
                </label>
                <input
                  type="tel"
                  required
                  dir="ltr"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="glass-input text-start font-mono tabular-nums"
                  placeholder="+20 100 000 0000"
                />
              </div>
            </div>

            <div className="mt-4 flex justify-end">
              <button
                type="submit"
                disabled={savingPrivate || isBanned || !isConfigured}
                className="glass-btn-secondary"
              >
                {savingPrivate ? t.common.saving : t.seller.savePrivateBtn}
              </button>
            </div>
          </form>

          {/* Property Form Glass Card */}
          <form onSubmit={handleSubmitProperty} className="glass-panel space-y-6 p-6">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              {t.seller.propertySectionTitle}
            </h3>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1.5 sm:col-span-2 lg:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.seller.titleLabel}
                </label>
                <input
                  type="text"
                  required
                  minLength={5}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={t.seller.titlePlaceholder}
                  className="glass-input"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.seller.typeLabel}
                </label>
                <select
                  value={propertyType}
                  onChange={(e) => setPropertyType(e.target.value as PropertyType)}
                  className="glass-input"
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
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.seller.priceLabel}
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className="glass-input font-mono tabular-nums"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.seller.paymentLabel}
                </label>
                <select
                  value={paymentTerms}
                  onChange={(e) => setPaymentTerms(e.target.value as PaymentTerms)}
                  className="glass-input"
                >
                  {(Object.keys(PAYMENT_TERMS_LABELS_I18N[locale]) as PaymentTerms[]).map(
                    (term) => (
                      <option key={term} value={term}>
                        {PAYMENT_TERMS_LABELS_I18N[locale][term]}
                      </option>
                    )
                  )}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.seller.areaLabel}
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  value={areaSqm}
                  onChange={(e) => setAreaSqm(e.target.value)}
                  className="glass-input font-mono tabular-nums"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.seller.roomsLabel}
                </label>
                <input
                  type="number"
                  min={0}
                  value={rooms}
                  onChange={(e) => setRooms(e.target.value)}
                  className="glass-input font-mono tabular-nums"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.seller.bathroomsLabel}
                </label>
                <input
                  type="number"
                  min={0}
                  value={bathrooms}
                  onChange={(e) => setBathrooms(e.target.value)}
                  className="glass-input font-mono tabular-nums"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.seller.floorLabel}
                </label>
                <input
                  type="number"
                  value={floorNumber}
                  onChange={(e) => setFloorNumber(e.target.value)}
                  className="glass-input font-mono tabular-nums"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.seller.finishingLabel}
                </label>
                <select
                  value={finishingStatus}
                  onChange={(e) =>
                    setFinishingStatus(e.target.value as FinishingStatus)
                  }
                  className="glass-input"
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
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.seller.orientationLabel}
                </label>
                <select
                  value={orientation}
                  onChange={(e) => setOrientation(e.target.value as Orientation)}
                  className="glass-input"
                >
                  {ORIENTATIONS.map((ori) => (
                    <option key={ori} value={ori}>
                      {ORIENTATION_LABELS_I18N[locale][ori]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.seller.cityLabel}
                </label>
                <input
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="glass-input"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.seller.districtLabel}
                </label>
                <input
                  type="text"
                  required
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  className="glass-input"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.seller.addressLabel}
                </label>
                <input
                  type="text"
                  required
                  value={fullAddress}
                  onChange={(e) => setFullAddress(e.target.value)}
                  className="glass-input"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.seller.descLabel}
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="glass-input"
                />
              </div>
            </div>

            {/* Photos Upload + Bold Warning */}
            <div className="space-y-4 border-t border-slate-200/60 pt-5 dark:border-white/10">
              <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                {t.seller.photosSectionTitle}
              </h4>

              <div className="flex items-start gap-3 rounded-xl border border-amber-400/40 bg-amber-500/12 p-4 text-amber-900 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
                <div className="space-y-0.5">
                  <p className="text-sm font-bold">
                    {t.seller.photoWarningTitle}
                  </p>
                  <p className="text-xs opacity-90">{t.seller.photoWarningDesc}</p>
                </div>
              </div>

              <label className="glass-subtle flex cursor-pointer flex-col items-center justify-center gap-2 border-dashed border-teal-500/40 px-4 py-8 text-center hover:border-teal-500 hover:bg-teal-500/8">
                <ImagePlus className="h-6 w-6 text-teal-600 dark:text-teal-400" />
                <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {t.seller.pickPhotos} ({files.length})
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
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
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {previews.map((src, idx) => {
                    const isFlagged = flaggedIndexes.has(idx);
                    return (
                      <div
                        key={src}
                        className={`group relative aspect-[4/3] overflow-hidden rounded-xl border bg-slate-200/40 ${
                          isFlagged
                            ? 'border-amber-500 ring-2 ring-amber-500/35'
                            : 'border-white/40 dark:border-white/10'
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
                          className="absolute top-2 end-2 rounded-lg bg-slate-950/70 p-1.5 text-white opacity-90 hover:bg-red-600"
                          aria-label="Remove image"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleFlagIndex(idx)}
                          className={`absolute bottom-2 start-2 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold backdrop-blur-md transition-colors ${
                            isFlagged
                              ? 'bg-amber-500 text-slate-950'
                              : 'bg-slate-950/65 text-white hover:bg-amber-500 hover:text-slate-950'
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

              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={confirmedNoPhone}
                  onChange={(e) => setConfirmedNoPhone(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                />
                <span>{t.seller.confirmNoPhoneUpload}</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              {!profile && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t.seller.signInPrompt}
                </p>
              )}
              <button
                type="submit"
                disabled={submitting || isBanned || !isConfigured}
                className="glass-btn-primary ms-auto px-6 py-3 text-sm"
              >
                {submitting ? t.seller.submitting : t.seller.submitBtn}
              </button>
            </div>
          </form>
        </div>
      ) : (
        <div className="glass-panel overflow-hidden">
          {loadingListings ? (
            <p className="p-12 text-center text-sm text-slate-500 dark:text-slate-400">
              {t.common.loading}
            </p>
          ) : myListings.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-500/12 text-teal-600 dark:text-teal-300">
                <Building2 className="h-5 w-5" />
              </div>
              <p className="mt-4 max-w-md text-sm text-slate-500 dark:text-slate-400">
                {!isConfigured || !profile
                  ? t.seller.myListingsEmptyUnconfigured
                  : t.seller.myListingsEmpty}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-200/60 dark:divide-white/10">
              {myListings.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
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
                      <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatDateTimeLocalized(item.created_at, locale)}
                      </span>
                    </div>
                    <h4 className="text-base font-semibold text-slate-900 dark:text-white">
                      {item.title}
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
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
                  <div className="shrink-0 text-end">
                    <p className="font-mono text-base font-bold tabular-nums text-teal-700 dark:text-teal-300">
                      {formatCurrencyEGP(Number(item.price), locale)}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {item.property_images?.length ?? 0} {t.properties.photos}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
