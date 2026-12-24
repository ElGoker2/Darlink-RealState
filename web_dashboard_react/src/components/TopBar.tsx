import {
  Building2,
  Globe,
  LogIn,
  Menu,
  Moon,
  RefreshCw,
  Sun,
} from 'lucide-react';
import type { Profile } from '../types/database';
import { usePreferences } from '../contexts/AppPreferencesContext';
import { getDict } from '../lib/i18n';
import { getInitials } from '../lib/formatters';

export type AppPortalMode = 'admin' | 'user';

interface TopBarProps {
  portalMode: AppPortalMode;
  onChangePortalMode: (mode: AppPortalMode) => void;
  title: string;
  profile: Profile | null;
  isAdmin: boolean;
  isConfigured: boolean;
  isAuthenticated: boolean;
  isRefreshing: boolean;
  onRefresh: () => void;
  onOpenMobileMenu?: () => void;
  onOpenAuth: () => void;
  onOpenProfile: () => void;
  onOpenSetup: () => void;
}

export function TopBar({
  portalMode,
  onChangePortalMode,
  title,
  profile,
  isAdmin,
  isConfigured,
  isAuthenticated,
  isRefreshing,
  onRefresh,
  onOpenMobileMenu,
  onOpenAuth,
  onOpenProfile,
  onOpenSetup,
}: TopBarProps) {
  const { locale, toggleLocale, isDark, toggleTheme } = usePreferences();
  const t = getDict(locale);

  const showPortalSwitcher = Boolean(profile && isAdmin);

  return (
    <header className="sticky top-0 z-20 flex min-h-16 items-center justify-between gap-3 border-b border-white/60 bg-white/62 px-4 py-2 backdrop-blur-2xl dark:border-white/10 dark:bg-slate-950/60 sm:px-6 lg:px-8">
      {/* Start Zone: Menu / Brand / Breadcrumb */}
      <div className="flex min-w-0 items-center gap-3">
        {onOpenMobileMenu && (
          <button
            type="button"
            onClick={onOpenMobileMenu}
            className="rounded-xl p-2 text-slate-600 hover:bg-white/70 dark:text-slate-300 dark:hover:bg-white/10 lg:hidden"
            aria-label={t.common.openMenu}
          >
            <Menu className="h-5 w-5" />
          </button>
        )}

        {portalMode === 'user' && (
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-[0_6px_18px_rgba(13,148,136,0.3)]">
            <Building2 className="h-4 w-4" />
          </div>
        )}

        <div className="flex min-w-0 items-center gap-2 text-sm">
          <span className="hidden font-display font-bold text-slate-900 dark:text-white sm:inline whitespace-nowrap">
            {t.brand}
          </span>
          <span className="hidden text-slate-400/70 sm:inline" aria-hidden="true">
            /
          </span>
          <h1 className="truncate font-display text-sm font-semibold text-slate-800 dark:text-slate-100 sm:text-base">
            {title}
          </h1>
        </div>
      </div>

      {/* Utility Controls */}
      <div className="flex shrink-0 items-center gap-2">
        {/* Portal Switcher (strictly visible to signed-in admins only) */}
        {showPortalSwitcher && (
          <div className="hidden items-center gap-1 rounded-xl border border-slate-200/70 bg-white/50 p-1 backdrop-blur-md dark:border-white/10 dark:bg-slate-900/50 md:flex">
            <button
              type="button"
              onClick={() => onChangePortalMode('user')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-all whitespace-nowrap ${
                portalMode === 'user'
                  ? 'bg-gradient-to-l from-teal-600 to-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {t.portalUser}
            </button>
            <button
              type="button"
              onClick={() => onChangePortalMode('admin')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-all whitespace-nowrap ${
                portalMode === 'admin'
                  ? 'bg-gradient-to-l from-teal-600 to-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {t.portalAdmin}
            </button>
          </div>
        )}

        {/* Language Switcher AR / EN */}
        <button
          type="button"
          onClick={toggleLocale}
          className="glass-btn-secondary px-2.5 py-2 text-xs whitespace-nowrap"
          aria-label="Switch language"
          title="AR / EN"
        >
          <Globe className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
          <span className="font-mono font-semibold">
            {locale === 'ar' ? 'EN' : 'AR'}
          </span>
        </button>

        {/* Dark / Light Theme Toggle */}
        <button
          type="button"
          onClick={toggleTheme}
          className="glass-btn-secondary px-2.5 py-2"
          aria-label={isDark ? t.common.lightMode : t.common.darkMode}
          title={isDark ? t.common.lightMode : t.common.darkMode}
        >
          {isDark ? (
            <Sun className="h-4 w-4 text-amber-400" />
          ) : (
            <Moon className="h-4 w-4 text-slate-700" />
          )}
        </button>

        {/* Refresh for Admin Console */}
        {isConfigured && isAuthenticated && portalMode === 'admin' && isAdmin && (
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            className="glass-btn-secondary px-3 py-2 text-xs whitespace-nowrap"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
            />
            <span className="hidden sm:inline">{t.common.refresh}</span>
          </button>
        )}

        {/* Signed-in Profile Avatar button OR Sign In / Setup */}
        {isConfigured && profile ? (
          <button
            type="button"
            onClick={onOpenProfile}
            className="glass-btn-secondary gap-2 px-2 py-1.5 text-xs whitespace-nowrap"
            title={t.common.myProfile}
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-teal-500/15 text-[10px] font-bold text-teal-700 dark:text-teal-300">
              {profile.avatar_url ? (
                <img
                  src={profile.avatar_url}
                  alt={profile.full_name}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                getInitials(profile.full_name)
              )}
            </span>
            <span className="hidden max-w-[100px] truncate font-semibold sm:inline">
              {t.common.myProfile}
            </span>
          </button>
        ) : isConfigured ? (
          <button
            type="button"
            onClick={onOpenAuth}
            className="glass-btn-primary px-3.5 py-2 text-xs whitespace-nowrap"
          >
            <LogIn className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t.common.signIn}</span>
          </button>
        ) : (
          isAdmin &&
          portalMode === 'admin' && (
            <button
              type="button"
              onClick={onOpenSetup}
              className="glass-btn-primary px-3.5 py-2 text-xs whitespace-nowrap"
            >
              <span>{t.common.setupGuide}</span>
            </button>
          )
        )}
      </div>
    </header>
  );
}
