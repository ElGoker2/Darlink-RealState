import { useMemo, useState } from 'react';
import { Ban, CheckCircle2, Search, Users } from 'lucide-react';
import type { DashboardSection, Profile, UserRole } from '../types/database';
import { usePreferences } from '../contexts/AppPreferencesContext';
import { getDict, ROLE_LABELS_I18N } from '../lib/i18n';
import { formatDateTimeLocalized, getInitials } from '../lib/formatters';

interface UsersManagementViewProps {
  profiles: Profile[];
  isConfigured: boolean;
  isAdmin: boolean;
  currentAdminId: string | null;
  onChangeRole: (userId: string, role: UserRole) => Promise<void>;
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
  onChangeRole,
  onBanToggle,
  onNavigate,
}: UsersManagementViewProps) {
  const { locale } = usePreferences();
  const t = getDict(locale);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<UserRole | 'all' | 'banned'>(
    'all'
  );
  const [banTarget, setBanTarget] = useState<Profile | null>(null);
  const [banReason, setBanReason] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return profiles.filter((user) => {
      if (roleFilter === 'banned' && !user.is_banned) return false;
      if (
        roleFilter !== 'all' &&
        roleFilter !== 'banned' &&
        user.role !== roleFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        user.full_name.toLowerCase().includes(q) ||
        (user.email ?? '').toLowerCase().includes(q)
      );
    });
  }, [profiles, search, roleFilter]);

  const roleFilters: Array<{ id: UserRole | 'all' | 'banned'; label: string }> = [
    { id: 'all', label: t.users.tabs.all },
    { id: 'buyer', label: t.users.tabs.buyer },
    { id: 'seller', label: t.users.tabs.seller },
    { id: 'broker', label: t.users.tabs.broker },
    { id: 'admin', label: t.users.tabs.admin },
    { id: 'banned', label: t.users.tabs.banned },
  ];

  const handleRoleChange = async (userId: string, role: UserRole) => {
    setBusyId(userId);
    try {
      await onChangeRole(userId, role);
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
    <div className="space-y-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="glass-subtle flex flex-wrap items-center gap-1 p-1">
          {roleFilters.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRoleFilter(tab.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-all whitespace-nowrap ${
                roleFilter === tab.id
                  ? 'bg-gradient-to-l from-teal-600 to-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.users.searchPlaceholder}
            className="glass-input ps-9"
          />
        </div>
      </div>

      <div className="glass-panel overflow-hidden">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-500/12 text-teal-600 dark:text-teal-300">
              <Users className="h-5 w-5" />
            </div>
            <h2 className="mt-4 font-display text-base font-semibold text-slate-900 dark:text-white">
              {t.users.emptyTitle}
            </h2>
            <p className="mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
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
            <table className="min-w-full divide-y divide-slate-200/60 text-start text-sm dark:divide-white/10">
              <thead className="bg-white/40 text-xs font-medium text-slate-500 dark:bg-slate-900/40 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3.5 text-start">{t.users.colUser}</th>
                  <th className="px-5 py-3.5 text-start">{t.users.colRole}</th>
                  <th className="px-5 py-3.5 text-start">{t.users.colStatus}</th>
                  <th className="px-5 py-3.5 text-start">{t.users.colJoined}</th>
                  <th className="px-5 py-3.5 text-start">{t.users.colActions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-white/10">
                {filtered.map((user) => {
                  const isSelf = user.id === currentAdminId;
                  const busy = busyId === user.id;
                  return (
                    <tr
                      key={user.id}
                      className="transition-colors hover:bg-white/40 dark:hover:bg-white/5"
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-teal-500/15 text-xs font-bold text-teal-700 dark:bg-teal-400/15 dark:text-teal-300">
                            {getInitials(user.full_name)}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-900 dark:text-white">
                              {user.full_name}
                            </p>
                            <p
                              dir="ltr"
                              className="truncate text-start text-xs text-slate-500 dark:text-slate-400"
                            >
                              {user.email ?? '—'}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="status-pill border-slate-300/60 bg-white/50 text-slate-700 dark:border-white/12 dark:bg-slate-800/60 dark:text-slate-200">
                          {ROLE_LABELS_I18N[locale][user.role]}
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        {user.is_banned ? (
                          <div className="space-y-0.5">
                            <span className="status-pill border-red-400/30 bg-red-500/12 text-red-700 dark:text-red-300">
                              <Ban className="h-3 w-3" />
                              {t.users.banned}
                            </span>
                            {user.ban_reason && (
                              <p className="max-w-xs truncate text-[11px] text-slate-500 dark:text-slate-400">
                                {user.ban_reason}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="status-pill border-emerald-400/30 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" />
                            {t.users.active}
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                        {formatDateTimeLocalized(user.created_at, locale)}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2">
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
                            className="glass-input w-auto py-1.5 text-xs"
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
                              className="glass-btn-secondary py-1.5 text-xs whitespace-nowrap"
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
                              className="rounded-xl border border-red-400/35 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-500/20 disabled:opacity-50 dark:text-red-300 whitespace-nowrap"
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
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              {t.users.banModalTitle}: {banTarget.full_name}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {t.users.banModalDesc}
            </p>

            <div className="mt-4 space-y-1.5">
              <label
                htmlFor="ban-reason-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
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
