import { useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  Ban,
  CheckCircle2,
  Clock,
  Search,
  ShieldOff,
  Users,
} from 'lucide-react';
import type { DashboardSection, Profile, UserRole } from '../types/database';
import { usePreferences } from '../contexts/AppPreferencesContext';
import { getDict, ROLE_LABELS_I18N } from '../lib/i18n';
import { formatDateTimeLocalized, getInitials } from '../lib/formatters';
import { isUserVerified } from '../lib/verification';

interface UsersManagementViewProps {
  profiles: Profile[];
  isConfigured: boolean;
  isAdmin: boolean;
  currentAdminId: string | null;
  focusedUserId?: string | null;
  onClearFocus?: () => void;
  onChangeRole: (userId: string, role: UserRole) => Promise<void>;
  onToggleVerify: (userId: string, isVerified: boolean) => Promise<void>;
  onBanToggle: (params: {
    userId: string;
    isBanned: boolean;
    banReason?: string;
  }) => Promise<void>;
  onNavigate: (section: DashboardSection) => void;
}

export function UsersManagementView({
  profiles,
  isConfigured,
  isAdmin,
  currentAdminId,
  focusedUserId,
  onClearFocus,
  onChangeRole,
  onToggleVerify,
  onBanToggle,
  onNavigate,
}: UsersManagementViewProps) {
  const { locale } = usePreferences();
  const t = getDict(locale);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<
    UserRole | 'all' | 'verified' | 'banned'
  >('all');
  const [banTarget, setBanTarget] = useState<Profile | null>(null);
  const [banReason, setBanReason] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [brokenAvatarIds, setBrokenAvatarIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!focusedUserId) return;
    const target = profiles.find((u) => u.id === focusedUserId);
    if (target) {
      setRoleFilter('all');
      setSearch(target.email || target.full_name || target.id);
    }
    onClearFocus?.();
  }, [focusedUserId, profiles, onClearFocus]);

  useEffect(() => {
    if (!banTarget) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && busyId !== banTarget.id) {
        setBanTarget(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [banTarget, busyId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return profiles.filter((user) => {
      if (roleFilter === 'banned' && !user.is_banned) return false;
      if (roleFilter === 'verified' && !isUserVerified(user)) return false;
      if (
        roleFilter !== 'all' &&
        roleFilter !== 'banned' &&
        roleFilter !== 'verified' &&
        user.role !== roleFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        user.full_name.toLowerCase().includes(q) ||
        (user.email ?? '').toLowerCase().includes(q) ||
        user.id.toLowerCase().includes(q)
      );
    });
  }, [profiles, search, roleFilter]);

  const roleFilters: Array<{
    id: UserRole | 'all' | 'verified' | 'banned';
    label: string;
    count: number;
  }> = [
    { id: 'all', label: t.users.tabs.all, count: profiles.length },
    {
      id: 'verified',
      label: t.users.tabs.verified,
      count: profiles.filter((u) => isUserVerified(u)).length,
    },
    {
      id: 'buyer',
      label: t.users.tabs.buyer,
      count: profiles.filter((u) => u.role === 'buyer').length,
    },
    {
      id: 'seller',
      label: t.users.tabs.seller,
      count: profiles.filter((u) => u.role === 'seller').length,
    },
    {
      id: 'broker',
      label: t.users.tabs.broker,
      count: profiles.filter((u) => u.role === 'broker').length,
    },
    {
      id: 'admin',
      label: t.users.tabs.admin,
      count: profiles.filter((u) => u.role === 'admin').length,
    },
    {
      id: 'banned',
      label: t.users.tabs.banned,
      count: profiles.filter((u) => u.is_banned).length,
    },
  ];

  const handleRoleChange = async (userId: string, role: UserRole) => {
    setBusyId(userId);
    try {
      await onChangeRole(userId, role);
    } finally {
      setBusyId(null);
    }
  };

  const handleVerifyToggle = async (user: Profile) => {
    setBusyId(user.id);
    try {
      await onToggleVerify(user.id, !isUserVerified(user));
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmBan = async () => {
    if (!banTarget) return;
    setBusyId(banTarget.id);
    try {
      await onBanToggle({
        userId: banTarget.id,
        isBanned: true,
        banReason,
      });
      setBanTarget(null);
      setBanReason('');
    } finally {
      setBusyId(null);
    }
  };

  const handleUnban = async (userId: string) => {
    setBusyId(userId);
    try {
      await onBanToggle({ userId, isBanned: false });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-7">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="glass-subtle flex flex-wrap items-center gap-2.5 p-2">
          {roleFilters.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRoleFilter(tab.id)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-all whitespace-nowrap ${
                roleFilter === tab.id
                  ? 'nav-pill-active'
                  : 'text-[var(--color-text-secondary)] hover:bg-white/50 hover:text-[var(--color-text-primary)] dark:hover:bg-white/5'
              }`}
            >
              {tab.id === 'verified' && <BadgeCheck className="h-3.5 w-3.5" />}
              <span>{tab.label}</span>
              <span className="font-mono text-[11px] tabular-nums opacity-75">
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="pointer-events-none absolute top-1/2 start-3.5 h-4 w-4 -translate-y-1/2 text-[var(--color-text-muted)]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.users.searchPlaceholder}
            className="glass-input ps-10"
          />
        </div>
      </div>

      <div className="glass-panel overflow-hidden">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--color-surface-tint)] text-[var(--color-primary)]">
              <Users className="h-5 w-5" />
            </div>
            <h2 className="mt-4 font-display text-base font-semibold text-[var(--color-text-primary)]">
              {t.users.emptyTitle}
            </h2>
            <p className="mt-1.5 max-w-md text-sm text-[var(--color-text-secondary)]">
              {!isConfigured ? t.users.emptyUnconfigured : t.users.emptyReady}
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
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[var(--color-border-subtle)] text-start text-sm">
              <thead className="bg-[var(--color-surface-tint)] text-xs font-semibold text-[var(--color-text-secondary)]">
                <tr>
                  <th className="px-5 py-4 text-start">{t.users.colUser}</th>
                  <th className="px-5 py-4 text-start">{t.users.colRole}</th>
                  <th className="px-5 py-4 text-start">{t.users.colStatus}</th>
                  <th className="px-5 py-4 text-start">{t.users.colJoined}</th>
                  <th className="px-5 py-4 text-start">{t.users.colActions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border-subtle)]">
                {filtered.map((user) => {
                  const isSelf = user.id === currentAdminId;
                  const busy = busyId === user.id;
                  const verified = isUserVerified(user);
                  return (
                    <tr
                      key={user.id}
                      className="transition-colors hover:bg-[var(--color-surface-tint)]/55"
                    >
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[var(--color-surface-tint)] text-xs font-bold text-[var(--color-primary)] ring-1 ring-[#DCE7F5] dark:text-[#93C5FD] dark:ring-[#3B7DD8]/35">
                            {user.avatar_url && !brokenAvatarIds[user.id] ? (
                              <img
                                src={user.avatar_url}
                                alt={user.full_name}
                                referrerPolicy="no-referrer"
                                onError={() =>
                                  setBrokenAvatarIds((prev) => ({
                                    ...prev,
                                    [user.id]: true,
                                  }))
                                }
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              getInitials(user.full_name)
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="flex items-center gap-1.5 font-semibold text-[var(--color-text-primary)]">
                              <span className="truncate">{user.full_name}</span>
                              {verified && (
                                <span
                                  title={t.users.verifiedBadge}
                                  className="inline-flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-[#1D56A3] text-white"
                                >
                                  <BadgeCheck className="h-3 w-3" />
                                </span>
                              )}
                            </p>
                            <p
                              dir="ltr"
                              className="truncate text-start text-xs text-[var(--color-text-secondary)]"
                            >
                              {user.email ?? '—'}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <span className="status-pill border-[var(--color-border-subtle)] bg-[var(--color-surface-tint)] text-[var(--color-primary)] dark:text-[#93C5FD]">
                          {ROLE_LABELS_I18N[locale][user.role]}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex flex-wrap items-center gap-2">
                          {user.is_banned ? (
                            <span className="status-pill border-red-400/30 bg-red-500/12 text-red-700 dark:text-red-300">
                              <Ban className="h-3 w-3" />
                              {t.users.banned}
                            </span>
                          ) : (
                            <span className="status-pill border-emerald-400/30 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300">
                              <CheckCircle2 className="h-3 w-3" />
                              {t.users.active}
                            </span>
                          )}
                          {verified ? (
                            <span className="status-pill border-[#1D56A3]/30 bg-[#EBF2FA] text-[#0F2D5C] dark:border-[#3B7DD8]/40 dark:bg-[#1D56A3]/25 dark:text-[#93C5FD]">
                              <BadgeCheck className="h-3.5 w-3.5" />
                              <span>{t.profile.verifiedBadge}</span>
                            </span>
                          ) : (
                            <span className="status-pill border-amber-400/35 bg-amber-500/12 text-amber-800 dark:text-amber-300">
                              <Clock className="h-3.5 w-3.5" />
                              <span>{t.profile.pendingVerificationBadge}</span>
                            </span>
                          )}
                        </div>
                        {user.is_banned && user.ban_reason && (
                          <p className="mt-1 max-w-xs truncate text-[11px] text-[#3A5780] dark:text-slate-400">
                            {user.ban_reason}
                          </p>
                        )}
                      </td>
                      <td className="px-5 py-4 font-mono text-xs tabular-nums text-[var(--color-text-muted)]">
                        {formatDateTimeLocalized(user.created_at, locale)}
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <button
                            type="button"
                            disabled={!isAdmin || busy}
                            onClick={() => void handleVerifyToggle(user)}
                            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-all disabled:opacity-50 whitespace-nowrap ${
                              verified
                                ? 'border-[#1D56A3]/35 bg-[#EBF2FA] text-[#0F2D5C] hover:bg-[#DCE7F5] dark:border-[#3B7DD8]/45 dark:bg-[#1D56A3]/25 dark:text-[#BFDBFE]'
                                : 'border-emerald-400/40 bg-emerald-500/12 text-emerald-800 hover:bg-emerald-500/22 dark:text-emerald-200'
                            }`}
                          >
                            {verified ? (
                              <>
                                <ShieldOff className="h-3.5 w-3.5" />
                                <span>{t.users.unverifyBtn}</span>
                              </>
                            ) : (
                              <>
                                <BadgeCheck className="h-3.5 w-3.5" />
                                <span>{t.users.verifyBtn}</span>
                              </>
                            )}
                          </button>

                          <select
                            aria-label={user.full_name}
                            disabled={!isAdmin || isSelf || busy}
                            value={user.role}
                            onChange={(e) =>
                              void handleRoleChange(
                                user.id,
                                e.target.value as UserRole
                              )
                            }
                            className="glass-input w-auto py-2 text-xs"
                          >
                            <option value="buyer">{ROLE_LABELS_I18N[locale].buyer}</option>
                            <option value="seller">{ROLE_LABELS_I18N[locale].seller}</option>
                            <option value="broker">{ROLE_LABELS_I18N[locale].broker}</option>
                            <option value="admin">{ROLE_LABELS_I18N[locale].admin}</option>
                          </select>

                          {user.is_banned ? (
                            <button
                              type="button"
                              disabled={!isAdmin || busy}
                              onClick={() => void handleUnban(user.id)}
                              className="glass-btn-secondary py-2 text-xs whitespace-nowrap"
                            >
                              {t.users.unbanBtn}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={!isAdmin || isSelf || busy}
                              onClick={() => {
                                setBanTarget(user);
                                setBanReason('');
                              }}
                              className="rounded-xl border border-red-400/35 bg-red-500/10 px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-500/20 disabled:opacity-50 dark:text-red-300 whitespace-nowrap"
                            >
                              {t.users.banBtn}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {banTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-md">
          <div className="glass-panel-strong w-full max-w-md p-6">
            <h3 className="font-display text-base font-bold text-[#0F2D5C] dark:text-white">
              {t.users.banModalTitle}: {banTarget.full_name}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#3A5780] dark:text-slate-400">
              {t.users.banModalDesc}
            </p>

            <div className="mt-4 space-y-1.5">
              <label
                htmlFor="ban-reason-input"
                className="block text-xs font-semibold text-[#0F2D5C] dark:text-slate-300"
              >
                {t.users.banReasonLabel}
              </label>
              <textarea
                id="ban-reason-input"
                rows={3}
                value={banReason}
                onChange={(e) => setBanReason(e.target.value)}
                placeholder={t.users.banReasonPlaceholder}
                className="glass-input"
              />
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setBanTarget(null)}
                className="glass-btn-secondary"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={busyId === banTarget.id}
                onClick={() => void handleConfirmBan()}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {t.users.confirmBan}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
