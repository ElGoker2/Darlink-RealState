import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Camera,
  LogOut,
  Mail,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import type { Profile } from '../../types/database';
import { usePreferences } from '../../contexts/AppPreferencesContext';
import { getDict, ROLE_LABELS_I18N } from '../../lib/i18n';
import { getInitials } from '../../lib/formatters';
import { formatAppError } from '../../lib/normalizers';
import {
  fetchMyPrivateDetails,
  saveMyPrivateDetails,
  updateMyFullName,
  uploadAvatarAndSaveProfile,
} from '../../services/userPortalService';

interface ProfileViewProps {
  profile: Profile | null;
  isConfigured: boolean;
  onProfileUpdated: (patch: Partial<Profile>) => void;
  onRequireAuth: () => void;
  onSignOut: () => void;
  onError: (msg: string) => void;
  onSuccess: (msg: string) => void;
}

export function ProfileView({
  profile,
  isConfigured,
  onProfileUpdated,
  onRequireAuth,
  onSignOut,
  onError,
  onSuccess,
}: ProfileViewProps) {
  const { locale } = usePreferences();
  const t = getDict(locale);

  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [nationalId, setNationalId] = useState('');
  const [phone, setPhone] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [savingPrivate, setSavingPrivate] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  useEffect(() => {
    setFullName(profile?.full_name ?? '');
  }, [profile?.full_name]);

  useEffect(() => {
    if (!profile?.id || !isConfigured) return;

    fetchMyPrivateDetails(profile.id)
      .then((details) => {
        if (details) {
          setNationalId(details.national_id ?? '');
          setPhone(details.phone ?? '');
          if (details.full_name && !profile.full_name) {
            setFullName(details.full_name);
          }
        }
      })
      .catch((err) => {
        console.error('[profile] fetch private details failed', err);
      });
  }, [profile?.id, profile?.full_name, isConfigured]);

  if (!profile) {
    return (
      <div className="glass-panel flex flex-col items-center justify-center px-6 py-16 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-500/12 text-teal-600 dark:text-teal-300">
          <UserIcon className="h-6 w-6" />
        </div>
        <h2 className="mt-4 font-display text-base font-bold text-slate-900 dark:text-white">
          {t.profile.title}
        </h2>
        <p className="mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
          {t.profile.signInPrompt}
        </p>
        {isConfigured && (
          <button
            type="button"
            onClick={onRequireAuth}
            className="glass-btn-primary mt-5 px-6 py-2.5 text-sm"
          >
            {t.common.signIn}
          </button>
        )}
      </div>
    );
  }

  const handleAvatarChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !isConfigured) return;
    if (profile.is_banned) {
      onError(t.common.bannedBanner);
      return;
    }

    setUploadingAvatar(true);
    try {
      const avatarUrl = await uploadAvatarAndSaveProfile(profile.id, file);
      onProfileUpdated({ avatar_url: avatarUrl });
      onSuccess(t.profile.avatarUpdated);
    } catch (err) {
      console.error('[profile] avatar upload failed:', err);
      onError(formatAppError(err, 'Failed to upload avatar'));
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveName = async (e: FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !isConfigured) return;

    setSavingName(true);
    try {
      await updateMyFullName(profile.id, fullName);
      onProfileUpdated({ full_name: fullName.trim() });
      onSuccess(t.profile.nameUpdated);
    } catch (err) {
      console.error('[profile] update name failed:', err);
      onError(formatAppError(err, 'Failed to update name'));
    } finally {
      setSavingName(false);
    }
  };

  const handleSavePrivate = async (e: FormEvent) => {
    e.preventDefault();
    if (!isConfigured) return;

    setSavingPrivate(true);
    try {
      await saveMyPrivateDetails({
        userId: profile.id,
        fullName: fullName.trim() || profile.full_name,
        nationalId,
        phone,
      });
      if (fullName.trim() && fullName.trim() !== profile.full_name) {
        onProfileUpdated({ full_name: fullName.trim() });
      }
      onSuccess(t.profile.privateUpdated);
    } catch (err) {
      console.error('[profile] save private details failed:', err);
      onError(formatAppError(err, 'Failed to save private details'));
    } finally {
      setSavingPrivate(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Header / Avatar Card */}
      <div className="glass-panel p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl border border-white/60 bg-teal-500/15 shadow-sm dark:border-white/15">
              {profile.avatar_url ? (
                <img
                  src={profile.avatar_url}
                  alt={profile.full_name}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-xl font-bold text-teal-700 dark:text-teal-300">
                  {getInitials(profile.full_name)}
                </div>
              )}
            </div>

            <div className="space-y-1">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {profile.full_name}
              </h2>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="status-pill border-teal-400/35 bg-teal-500/12 text-teal-700 dark:text-teal-300">
                  {ROLE_LABELS_I18N[locale][profile.role]}
                </span>
                {profile.email && (
                  <span
                    dir="ltr"
                    className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400"
                  >
                    <Mail className="h-3.5 w-3.5" />
                    {profile.email}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {t.profile.avatarHint}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label
              className={`glass-btn-primary cursor-pointer px-4 py-2 text-xs whitespace-nowrap ${
                uploadingAvatar || profile.is_banned || !isConfigured
                  ? 'pointer-events-none opacity-60'
                  : ''
              }`}
            >
              <Camera className="h-3.5 w-3.5" />
              <span>
                {uploadingAvatar
                  ? t.profile.uploadingAvatar
                  : t.profile.changeAvatar}
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleAvatarChange}
                className="hidden"
              />
            </label>
          </div>
        </div>
      </div>

      {/* Basic Info Card */}
      <form onSubmit={handleSaveName} className="glass-panel space-y-4 p-6">
        <div>
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-white">
            <UserIcon className="h-4.5 w-4.5 text-teal-600 dark:text-teal-400" />
            <span>{t.profile.basicInfoTitle}</span>
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {t.profile.subtitle}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <label
              htmlFor="profile-full-name"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              {t.profile.fullNameLabel}
            </label>
            <input
              id="profile-full-name"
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
              {t.profile.emailLabel}
            </label>
            <input
              type="text"
              readOnly
              dir="ltr"
              value={profile.email ?? '—'}
              className="glass-input text-start opacity-75"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              {t.profile.roleLabel}
            </label>
            <input
              type="text"
              readOnly
              value={ROLE_LABELS_I18N[locale][profile.role]}
              className="glass-input opacity-75"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingName || !isConfigured}
            className="glass-btn-secondary"
          >
            {savingName ? t.common.saving : t.profile.saveNameBtn}
          </button>
        </div>
      </form>

      {/* Private Verification Details */}
      <form onSubmit={handleSavePrivate} className="glass-panel space-y-4 p-6">
        <div>
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-white">
            <ShieldCheck className="h-4.5 w-4.5 text-teal-600 dark:text-teal-400" />
            <span>{t.profile.privateTitle}</span>
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {t.profile.privateDesc}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="profile-national-id"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              {t.properties.nationalId}
            </label>
            <input
              id="profile-national-id"
              type="text"
              required
              value={nationalId}
              onChange={(e) => setNationalId(e.target.value)}
              placeholder="29901011234567"
              className="glass-input font-mono tabular-nums"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="profile-phone"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              {t.properties.phone}
            </label>
            <input
              id="profile-phone"
              type="tel"
              required
              dir="ltr"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+20 100 000 0000"
              className="glass-input text-start font-mono tabular-nums"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-2 rounded-xl border border-red-400/35 bg-red-500/10 px-4 py-2 text-xs font-semibold text-red-700 transition-colors hover:bg-red-500/20 dark:text-red-300"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>{t.common.signOut}</span>
          </button>

          <button
            type="submit"
            disabled={savingPrivate || !isConfigured}
            className="glass-btn-primary px-5 py-2 text-xs"
          >
            {savingPrivate ? t.common.saving : t.profile.savePrivateBtn}
          </button>
        </div>
      </form>
    </div>
  );
}
