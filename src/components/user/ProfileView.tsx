import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  BadgeCheck,
  Ban,
  Camera,
  Clock,
  LifeBuoy,
  LogOut,
  Mail,
  MessageSquare,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import type { Profile } from '../../types/database';
import { usePreferences } from '../../contexts/AppPreferencesContext';
import { getDict, ROLE_LABELS_I18N } from '../../lib/i18n';
import { getInitials } from '../../lib/formatters';
import { formatAppError } from '../../lib/normalizers';
import { isUserVerified } from '../../lib/verification';
import {
  fetchMyPrivateDetails,
  saveMyPrivateDetails,
  updateMyAccountRole,
  updateMyFullName,
  uploadAvatarAndSaveProfile,
} from '../../services/userPortalService';

interface ProfileViewProps {
  profile: Profile | null;
  isConfigured: boolean;
  unreadChatsCount?: number;
  onNavigateTab?: (tab: 'buyer' | 'seller' | 'chats' | 'profile') => void;
  onOpenSupport?: () => void;
  onProfileUpdated: (patch: Partial<Profile>) => void;
  onRequireAuth: () => void;
  onSignOut: () => void;
  onError: (msg: string) => void;
  onSuccess: (msg: string) => void;
}

export function ProfileView({
  profile,
  isConfigured,
  unreadChatsCount = 0,
  onNavigateTab,
  onOpenSupport,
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
  const [savingRole, setSavingRole] = useState(false);
  const [savingPrivate, setSavingPrivate] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [brokenAvatar, setBrokenAvatar] = useState(false);
  const profileNameRef = useRef(profile?.full_name ?? '');

  useEffect(() => {
    setBrokenAvatar(false);
  }, [profile?.avatar_url]);

  useEffect(() => {
    const nextName = profile?.full_name ?? '';
    profileNameRef.current = nextName;
    setFullName(nextName);
  }, [profile?.full_name]);

  useEffect(() => {
    if (!profile?.id || !isConfigured) {
      setNationalId('');
      setPhone('');
      if (!profile?.id) setFullName('');
      return;
    }
    let cancelled = false;

    fetchMyPrivateDetails(profile.id)
      .then((details) => {
        if (cancelled || !details) return;
        setNationalId(details.national_id ?? '');
        setPhone(details.phone ?? '');
        if (details.full_name && !profileNameRef.current) {
          setFullName(details.full_name);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          console.error('[profile] fetch private details failed', err);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [profile?.id, isConfigured]);

  if (!profile) {
    return (
      <section className="sky-panel-surface w-full px-8 py-20 text-center sm:px-12">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-[#DCE7F5] bg-[#EBF2FA] text-[#1D56A3] dark:border-[#DCE7F5]/35 dark:bg-[#EBF2FA]/15 dark:text-[#93C5FD]">
          <UserIcon className="h-7 w-7" />
        </div>
        <h2 className="mt-5 font-display text-xl font-bold text-[#0F2D5C] dark:text-white">
          {t.profile.title}
        </h2>
        <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-[#3A5780] dark:text-[#EBF2FA]/85">
          {t.profile.signInPrompt}
        </p>
        {isConfigured && (
          <button
            type="button"
            onClick={onRequireAuth}
            className="sky-panel-btn-primary mt-8 px-8 py-3 text-sm"
          >
            {t.common.signIn}
          </button>
        )}
      </section>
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

  const handleSwitchRole = async (nextRole: 'buyer' | 'seller') => {
    if (!isConfigured || savingRole || profile.role === nextRole) return;
    if (profile.role !== 'buyer' && profile.role !== 'seller') return;
    if (profile.is_banned) {
      onError(t.common.bannedBanner);
      return;
    }

    setSavingRole(true);
    try {
      await updateMyAccountRole(profile.id, nextRole);
      onProfileUpdated({ role: nextRole });
      onSuccess(t.profile.roleUpdated);
    } catch (err) {
      console.error('[profile] role switch failed:', err);
      onError(formatAppError(err, 'Failed to switch account role'));
    } finally {
      setSavingRole(false);
    }
  };

  const isVerified = isUserVerified(profile);
  const hasPrivateDocs = Boolean(nationalId.trim() && phone.trim());
  const canSelfSwitchRole =
    profile.role === 'buyer' || profile.role === 'seller';

  return (
    <div className="darlink-enter w-full space-y-10 px-1 py-2 sm:px-2 sm:py-3">
      {/* Crisp White & #0F2D5C Navy/Royal Profile Container in Light Mode (Dark Navy Glass in Dark Mode) */}
      <section className="sky-panel-surface p-7 sm:p-10 lg:p-12">
        {/* Profile Summary Header */}
        <div className="flex flex-col gap-8 pb-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
            <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-2xl border border-[#DCE7F5] bg-[#EBF2FA] shadow-[0_8px_22px_rgba(15,45,92,0.12)] sm:h-28 sm:w-28 dark:border-[#DCE7F5]/55 dark:bg-[#EBF2FA]/15 dark:shadow-[0_10px_28px_rgba(10,25,47,0.34)]">
              {profile.avatar_url && !brokenAvatar ? (
                <img
                  src={profile.avatar_url}
                  alt={profile.full_name}
                  referrerPolicy="no-referrer"
                  onError={() => setBrokenAvatar(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center font-display text-3xl font-bold text-[#0F2D5C] dark:text-white">
                  {getInitials(profile.full_name)}
                </div>
              )}
            </div>

            <div className="min-w-0 space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="truncate font-display text-2xl font-bold text-[#0F2D5C] dark:text-white sm:text-3xl">
                  {profile.full_name}
                </h2>
                {isVerified && (
                  <span
                    title={t.profile.verifiedBadge}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#1D56A3] text-white ring-2 ring-[#DCE7F5] dark:bg-[#3B7DD8] dark:ring-[#DCE7F5]/70"
                  >
                    <BadgeCheck className="h-4.5 w-4.5" />
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="sky-panel-badge px-4 py-2">
                  <UserIcon className="h-3.5 w-3.5 text-[#1D56A3] dark:text-[#93C5FD]" />
                  <span>{ROLE_LABELS_I18N[locale][profile.role]}</span>
                </span>

                {profile.is_banned ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-4 py-2 text-[11px] font-semibold leading-none text-red-700 whitespace-nowrap dark:border-red-300/45 dark:bg-red-500/25 dark:text-red-100">
                    <Ban className="h-3.5 w-3.5" />
                    <span>{t.profile.suspendedBadge}</span>
                  </span>
                ) : isVerified ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-4 py-2 text-[11px] font-semibold leading-none text-emerald-700 whitespace-nowrap dark:border-emerald-300/45 dark:bg-emerald-500/22 dark:text-emerald-100">
                    <BadgeCheck className="h-3.5 w-3.5" />
                    <span>{t.profile.verifiedBadge}</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-4 py-2 text-[11px] font-semibold leading-none text-amber-700 whitespace-nowrap dark:border-amber-300/45 dark:bg-amber-400/20 dark:text-amber-100">
                    <Clock className="h-3.5 w-3.5" />
                    <span>
                      {hasPrivateDocs
                        ? t.profile.pendingVerificationBadge
                        : t.users.unverifiedBadge}
                    </span>
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-1 text-xs text-[#3A5780] dark:text-[#EBF2FA]/85">
                {profile.email && (
                  <span dir="ltr" className="inline-flex items-center gap-2">
                    <Mail className="h-3.5 w-3.5 text-[#1D56A3] dark:text-[#93C5FD]" />
                    <span>{profile.email}</span>
                  </span>
                )}
                <span className="text-[11px] text-[#3A5780]/85 dark:text-[#EBF2FA]/70">
                  {t.profile.avatarHint}
                </span>
              </div>
            </div>
          </div>

          {/* Primary Actions: Change Photo + Single Contact Mediator Button */}
          <div className="flex flex-wrap items-center gap-3.5 lg:justify-end">
            <label
              className={`sky-panel-btn-secondary cursor-pointer px-5 py-3 text-xs whitespace-nowrap ${
                uploadingAvatar || profile.is_banned || !isConfigured
                  ? 'pointer-events-none opacity-60'
                  : ''
              }`}
            >
              <Camera className="h-4 w-4 text-[#1D56A3] dark:text-current" />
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

            {onOpenSupport && (
              <button
                type="button"
                onClick={onOpenSupport}
                className="sky-panel-btn-secondary px-5 py-3 text-xs whitespace-nowrap"
              >
                <LifeBuoy className="h-4 w-4 text-[#1D56A3] dark:text-[#93C5FD]" />
                <span>{t.profile.contactSupportBtn}</span>
              </button>
            )}

            {onNavigateTab && (
              <button
                type="button"
                onClick={() => onNavigateTab('chats')}
                title={t.profile.contactMediatorHint}
                className="sky-panel-btn-primary px-7 py-3 text-xs whitespace-nowrap"
              >
                <MessageSquare className="h-4 w-4" />
                <span>{t.profile.contactMediatorBtn}</span>
              </button>
            )}
          </div>
        </div>

        {/* Summary Stat Strip */}
        <div className="mt-10 grid grid-cols-1 gap-6 border-t border-[#DCE7F5] pt-10 sm:grid-cols-3 lg:gap-8 dark:border-[#DCE7F5]/22">
          <div className="sky-panel-subcard px-6 py-5">
            <p className="text-xs font-medium text-[#3A5780] dark:text-[#EBF2FA]/72">
              {t.profile.statusCardRole}
            </p>
            <p className="mt-2 font-display text-base font-bold text-[#0F2D5C] dark:text-white">
              {ROLE_LABELS_I18N[locale][profile.role]}
            </p>
          </div>
          <div className="sky-panel-subcard px-6 py-5">
            <p className="text-xs font-medium text-[#3A5780] dark:text-[#EBF2FA]/72">
              {t.profile.statusCardVerify}
            </p>
            <p className="mt-2 flex items-center gap-2 font-display text-base font-bold text-[#0F2D5C] dark:text-white">
              {profile.is_banned ? (
                <span>{t.profile.suspendedBadge}</span>
              ) : isVerified ? (
                <>
                  <BadgeCheck className="h-4.5 w-4.5 text-emerald-500 dark:text-emerald-300" />
                  <span>{t.profile.verifiedBadge}</span>
                </>
              ) : (
                <span>{t.profile.pendingVerificationBadge}</span>
              )}
            </p>
          </div>
          <div className="sky-panel-subcard px-6 py-5">
            <p className="text-xs font-medium text-[#3A5780] dark:text-[#EBF2FA]/72">
              {t.profile.statusCardMessages}
            </p>
            <p className="mt-2 font-mono text-base font-bold tabular-nums text-[#0F2D5C] dark:text-white">
              {unreadChatsCount}
            </p>
          </div>
        </div>

        {/* Edit Forms Grid */}
        <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-2 lg:gap-10">
          {/* Basic Info Card */}
          <form
            onSubmit={handleSaveName}
            className="sky-panel-subcard flex flex-col justify-between space-y-7 p-7 sm:p-8"
          >
            <div className="space-y-6">
              <div>
                <h3 className="flex items-center gap-3 font-display text-lg font-bold text-[#0F2D5C] dark:text-white">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#DCE7F5] bg-[#EBF2FA] text-[#1D56A3] dark:border-[#DCE7F5]/30 dark:bg-[#EBF2FA]/14 dark:text-[#93C5FD]">
                    <UserIcon className="h-4.5 w-4.5" />
                  </span>
                  <span>{t.profile.basicInfoTitle}</span>
                </h3>
                <p className="mt-2.5 text-xs leading-relaxed text-[#3A5780] dark:text-[#EBF2FA]/78">
                  {t.profile.subtitle}
                </p>
              </div>

              <div className="space-y-5">
                <div className="space-y-2.5">
                  <label
                    htmlFor="profile-full-name"
                    className="sky-panel-label"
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
                    className="sky-panel-input"
                  />
                </div>

                <div className="space-y-2.5">
                  <label className="sky-panel-label">
                    {t.profile.emailLabel}
                  </label>
                  <input
                    type="text"
                    readOnly
                    dir="ltr"
                    value={profile.email ?? '—'}
                    className="sky-panel-input text-start opacity-80"
                  />
                </div>

                <div className="space-y-2.5">
                  <label className="sky-panel-label">
                    {t.profile.roleLabel}
                  </label>
                  {canSelfSwitchRole ? (
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          disabled={savingRole || !isConfigured || profile.is_banned}
                          onClick={() => void handleSwitchRole('buyer')}
                          className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-all whitespace-nowrap ${
                            profile.role === 'buyer'
                              ? 'border-[#0F2D5C] bg-gradient-to-r from-[#0F2D5C] to-[#1D56A3] text-white shadow-[0_6px_18px_rgba(15,45,92,0.25)] dark:border-[#DCE7F5] dark:from-[#3B7DD8] dark:to-[#1D56A3] dark:shadow-[0_6px_18px_rgba(29,86,163,0.35)]'
                              : 'border-[#DCE7F5] bg-white text-[#0F2D5C] hover:bg-[#EBF2FA] dark:border-[#DCE7F5]/30 dark:bg-[#EBF2FA]/10 dark:text-[#EBF2FA]/85 dark:hover:bg-[#EBF2FA]/20'
                          }`}
                        >
                          {t.profile.buyerRoleBtn}
                        </button>
                        <button
                          type="button"
                          disabled={savingRole || !isConfigured || profile.is_banned}
                          onClick={() => void handleSwitchRole('seller')}
                          className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-all whitespace-nowrap ${
                            profile.role === 'seller'
                              ? 'border-[#0F2D5C] bg-gradient-to-r from-[#0F2D5C] to-[#1D56A3] text-white shadow-[0_6px_18px_rgba(15,45,92,0.25)] dark:border-[#DCE7F5] dark:from-[#3B7DD8] dark:to-[#1D56A3] dark:shadow-[0_6px_18px_rgba(29,86,163,0.35)]'
                              : 'border-[#DCE7F5] bg-white text-[#0F2D5C] hover:bg-[#EBF2FA] dark:border-[#DCE7F5]/30 dark:bg-[#EBF2FA]/10 dark:text-[#EBF2FA]/85 dark:hover:bg-[#EBF2FA]/20'
                          }`}
                        >
                          {t.profile.sellerRoleBtn}
                        </button>
                      </div>
                      <p className="text-[11px] leading-relaxed text-[#3A5780]/90 dark:text-[#EBF2FA]/72">
                        {t.profile.switchRoleHint}
                      </p>
                    </div>
                  ) : (
                    <input
                      type="text"
                      readOnly
                      value={ROLE_LABELS_I18N[locale][profile.role]}
                      className="sky-panel-input opacity-80"
                    />
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-4 border-t border-[#DCE7F5] pt-6 dark:border-[#DCE7F5]/20">
              <button
                type="submit"
                disabled={savingName || !isConfigured}
                className="sky-panel-btn-secondary px-6 py-3 text-xs"
              >
                {savingName ? t.common.saving : t.profile.saveNameBtn}
              </button>
            </div>
          </form>

          {/* Private Verification Details Card */}
          <form
            onSubmit={handleSavePrivate}
            className="sky-panel-subcard flex flex-col justify-between space-y-7 p-7 sm:p-8"
          >
            <div className="space-y-6">
              <div>
                <h3 className="flex items-center gap-3 font-display text-lg font-bold text-[#0F2D5C] dark:text-white">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#DCE7F5] bg-[#EBF2FA] text-[#1D56A3] dark:border-[#DCE7F5]/30 dark:bg-[#EBF2FA]/14 dark:text-[#93C5FD]">
                    <ShieldCheck className="h-4.5 w-4.5" />
                  </span>
                  <span>{t.profile.privateTitle}</span>
                </h3>
                <p className="mt-2.5 text-xs leading-relaxed text-[#3A5780] dark:text-[#EBF2FA]/78">
                  {t.profile.privateDesc}
                </p>
              </div>

              <div className="space-y-5">
                <div className="space-y-2.5">
                  <label
                    htmlFor="profile-national-id"
                    className="sky-panel-label"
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
                    className="sky-panel-input font-mono tabular-nums"
                  />
                </div>

                <div className="space-y-2.5">
                  <label htmlFor="profile-phone" className="sky-panel-label">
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
                    className="sky-panel-input text-start font-mono tabular-nums"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#DCE7F5] pt-6 dark:border-[#DCE7F5]/20">
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-5 py-3 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100 dark:border-red-300/45 dark:bg-red-500/20 dark:text-red-100 dark:hover:bg-red-500/32"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>{t.common.signOut}</span>
              </button>

              <button
                type="submit"
                disabled={savingPrivate || !isConfigured}
                className="sky-panel-btn-primary px-6 py-3 text-xs"
              >
                {savingPrivate ? t.common.saving : t.profile.savePrivateBtn}
              </button>
            </div>
          </form>
        </div>
      </section>
    </div>
  );
}
