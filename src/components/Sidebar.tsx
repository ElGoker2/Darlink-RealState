import { useEffect, useState } from 'react';
import {
  BadgeCheck,
  Bell,
  Building2,
  FolderCode,
  LogIn,
  LogOut,
  MessageSquareWarning,
  Shield,
  Users,
  X,
} from 'lucide-react';
import type { DashboardSection, Profile } from '../types/database';
import { usePreferences } from '../contexts/AppPreferencesContext';
import { getDict, ROLE_LABELS_I18N } from '../lib/i18n';
import { getInitials } from '../lib/formatters';
import { isUserVerified } from '../lib/verification';
import { DarlinkBrand } from './DarlinkBrand';

interface SidebarProps {
  activeSection: DashboardSection;
  onSelectSection: (section: DashboardSection) => void;
  unreadNotifications: number;
  pendingProperties: number;
  flaggedChats: number;
  profile: Profile | null;
  isConfigured: boolean;
  onOpenAuth: () => void;
  onSignOut: () => void;
  onSwitchToUserPortal: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeSection,
  onSelectSection,
  unreadNotifications,
  pendingProperties,
  flaggedChats,
  profile,
  isConfigured,
  onOpenAuth,
  onSignOut,
  onSwitchToUserPortal,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const { locale, isRtl } = usePreferences();
  const t = getDict(locale);
  const [brokenAvatar, setBrokenAvatar] = useState(false);

  useEffect(() => {
    setBrokenAvatar(false);
  }, [profile?.avatar_url]);

  const navItems: Array<{
    id: DashboardSection;
    label: string;
    icon: typeof Bell;
    count?: number;
  }> = [
    {
      id: 'notifications',
      label: t.nav.notifications,
      icon: Bell,
      count: unreadNotifications,
    },
    {
      id: 'properties',
      label: t.nav.properties,
      icon: Building2,
      count: pendingProperties,
    },
    {
      id: 'users',
      label: t.nav.users,
      icon: Users,
    },
    {
      id: 'chats',
      label: t.nav.chats,
      icon: MessageSquareWarning,
      count: flaggedChats,
    },
    {
      id: 'setup',
      label: t.nav.setup,
      icon: FolderCode,
    },
  ];

  const handleSelect = (id: DashboardSection) => {
    onSelectSection(id);
    onCloseMobile();
  };

  const sidebarContent = (
    <div className="flex h-full flex-col border-e border-[var(--color-border-subtle)] bg-[var(--color-surface-card)]/94 shadow-[4px_0_24px_rgba(15,45,92,0.04)] backdrop-blur-xl">
      {/* Brand header */}
      <div className="flex h-16 items-center justify-between border-b border-[var(--color-border-subtle)] px-5">
        <div className="flex items-center gap-2.5">
          <div className="nav-pill-active flex h-9 w-9 items-center justify-center rounded-xl">
            <Building2 className="h-4.5 w-4.5" />
          </div>
          <div className="flex flex-col leading-tight">
            <DarlinkBrand size="md" />
            <span className="text-[10px] font-semibold text-[var(--color-secondary)] whitespace-nowrap">
              {t.portalAdmin}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded-lg p-1.5 text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-tint)] lg:hidden"
          aria-label={t.common.closeMenu}
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Primary Navigation */}
      <nav className="flex-1 space-y-1.5 px-3 py-5" aria-label={t.portalAdmin}>
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all duration-150 whitespace-nowrap ${
                isActive
                  ? 'nav-pill-active'
                  : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-tint)] hover:text-[var(--color-primary)] dark:hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </span>
              {typeof item.count === 'number' && item.count > 0 && (
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : 'bg-amber-500/15 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}

        <div className="pt-4">
          <button
            type="button"
            onClick={() => {
              onSwitchToUserPortal();
              onCloseMobile();
            }}
            className="glass-btn-secondary w-full justify-start px-3.5 py-2.5 text-xs"
          >
            <Shield className="h-4 w-4 text-[var(--color-secondary)]" />
            <span className="truncate">{t.common.switchToUserPortal}</span>
          </button>
        </div>
      </nav>

      {/* Account Footer */}
      <div className="border-t border-[var(--color-border-subtle)] p-4">
        {profile ? (
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[var(--color-surface-tint)] text-sm font-bold text-[var(--color-primary)] ring-1 ring-[#DCE7F5] dark:text-[#93C5FD] dark:ring-[#3B7DD8]/35">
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
              </div>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-sm font-semibold text-[var(--color-text-primary)]">
                  <span className="truncate">{profile.full_name}</span>
                  {isUserVerified(profile) && (
                    <span
                      title={t.users.verifiedBadge}
                      className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#1D56A3] text-white"
                    >
                      <BadgeCheck className="h-2.5 w-2.5" />
                    </span>
                  )}
                </p>
                <p className="truncate text-xs text-[var(--color-text-secondary)]">
                  {ROLE_LABELS_I18N[locale][profile.role]}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="glass-btn-secondary w-full py-2 text-xs"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{t.common.signOut}</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs leading-relaxed text-[var(--color-text-secondary)]">
              {isConfigured ? t.notifications.emptyAdmin : t.common.connectBannerDesc}
            </p>
            <button
              type="button"
              onClick={onOpenAuth}
              disabled={!isConfigured}
              className="glass-btn-primary w-full py-2 text-xs"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>{t.common.signIn}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:fixed lg:inset-y-0 lg:z-30 lg:block lg:w-64 ${
          isRtl ? 'lg:right-0' : 'lg:left-0'
        }`}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside
            className={`fixed inset-y-0 w-72 max-w-[85vw] shadow-2xl ${
              isRtl ? 'right-0' : 'left-0'
            }`}
          >
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
