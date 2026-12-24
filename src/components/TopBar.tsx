import { useEffect, useState } from 'react';
import {
  BadgeCheck,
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
import { isUserVerified } from '../lib/verification';
import { DarlinkBrand } from './DarlinkBrand';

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
  adminAlertCount?: number;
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
  adminAlertCount = 0,
  onRefresh,
  onOpenMobileMenu,
  onOpenAuth,
  onOpenProfile,
  onOpenSetup,
}: TopBarProps) {
  const { locale, toggleLocale, isDark, toggleTheme } = usePreferences();
  const t = getDict(locale);
  const [brokenAvatar, setBrokenAvatar] = useState(false);

  useEffect(() => {
    setBrokenAvatar(false);
  }, [profile?.avatar_url]);

  const showPortalSwitcher = Boolean(profile && isAdmin);

  return (
    <header className="sticky top-0 z-20 border-b border-[var(--color-border-subtle)] bg-[var(--color-surface-card)]/90 shadow-[0_4px_18px_rgba(15,45,92,0.06)] backdrop-blur-xl">
      <div className="mx-auto flex min-h-16 w-full max-w-[1560px] items-center justify-between gap-4 px-5 py-2.5 sm:px-8 lg:px-12">
        {/* Start Zone: Menu / Brand / Breadcrumb */}
        <div className="flex min-w-0 items-center gap-3">
          {onOpenMobileMenu && (
            <button
              type="button"
              onClick={onOpenMobileMenu}
              className="relative rounded-xl p-2 text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-tint)] lg:hidden"
              aria-label={t.common.openMenu}
            >
              <Menu className="h-5 w-5" />
              {adminAlertCount > 0 && (
                <span className="absolute -top-0.5 -end-0.5 inline-flex min-w-[18px] items-center justify-center rounded-full bg-amber-500 px-1 py-0.5 font-mono text-[10px] font-bold leading-none text-slate-950 shadow-sm">
                  {adminAlertCount > 99 ? '99+' : adminAlertCount}
                </span>
              )}
            </button>
          )}

          {portalMode === 'user' && (
            <div className="nav-pill-active flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
              <Building2 className="h-5 w-5" />
            </div>
          )}

          <div className="flex min-w-0 items-center gap-2 text-sm sm:gap-2.5">
            <span className="inline-flex shrink-0">
              <DarlinkBrand size="md" />
            </span>
            <span className="hidden text-[var(--color-text-muted)] sm:inline" aria-hidden="true">
              /
            </span>
            <h1 className="hidden truncate font-display text-base font-bold text-[var(--color-text-primary)] sm:block sm:text-lg">
              {title}
            </h1>
          </div>
        </div>

        {/* Utility Controls */}
        <div className="flex shrink-0 items-center gap-2.5">
          {/* Portal Switcher (strictly visible to signed-in admins only) */}
          {showPortalSwitcher && (
            <div className="hidden items-center gap-1 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-tint)] p-1 md:flex">
              <button
                type="button"
                onClick={() => onChangePortalMode('user')}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all whitespace-nowrap ${
                  portalMode === 'user'
                    ? 'nav-pill-active'
                  : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
              }`}
            >
              {t.portalUser}
            </button>
            <button
              type="button"
              onClick={() => onChangePortalMode('admin')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-all whitespace-nowrap ${
                portalMode === 'admin'
                  ? 'nav-pill-active'
                  : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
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
          <Globe className="h-3.5 w-3.5 text-[var(--color-secondary)]" />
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
            <Moon className="h-4 w-4 text-[var(--color-primary)]" />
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
            <span className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[var(--color-surface-tint)] text-[10px] font-bold text-[var(--color-primary)] ring-1 ring-[#DCE7F5] dark:ring-[#3B7DD8]/40">
              {profile.avatar_url && !brokenAvatar ? (
                <img
                  src={profile.avatar_url}
                  alt={profile.full_name}
                  referrerPolicy="no-referrer"
                  onError={() => setBrokenAvatar(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                getInitials(profile.full_name)
              )}
            </span>
            <span className="hidden max-w-[100px] truncate font-semibold sm:inline">
              {t.common.myProfile}
            </span>
            {isUserVerified(profile) && (
              <span
                title={t.users.verifiedBadge}
                className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#1D56A3] text-white"
              >
                <BadgeCheck className="h-2.5 w-2.5" />
              </span>
            )}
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
      </div>
    </header>
  );
}
