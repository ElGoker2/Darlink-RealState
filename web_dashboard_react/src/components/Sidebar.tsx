import {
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
    <div className="flex h-full flex-col border-e border-white/60 bg-white/65 backdrop-blur-2xl dark:border-white/10 dark:bg-slate-950/65">
      {/* Brand header */}
      <div className="flex h-16 items-center justify-between border-b border-slate-200/70 px-5 dark:border-white/10">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-[0_6px_18px_rgba(13,148,136,0.32)]">
            <Building2 className="h-4.5 w-4.5" />
          </div>
          <div className="flex flex-col leading-tight">
            <span className="font-display text-base font-bold text-slate-900 dark:text-white whitespace-nowrap">
              {t.brand}
            </span>
            <span className="text-[10px] font-medium text-teal-700 dark:text-teal-300 whitespace-nowrap">
              {t.portalAdmin}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/60 dark:text-slate-400 dark:hover:bg-white/10 lg:hidden"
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
                  ? 'bg-gradient-to-l from-teal-600 to-emerald-600 text-white shadow-[0_6px_18px_rgba(13,148,136,0.28)]'
                  : 'text-slate-700 hover:bg-white/75 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-white/8 dark:hover:text-white'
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
            <Shield className="h-4 w-4 text-teal-600 dark:text-teal-400" />
            <span className="truncate">{t.common.switchToUserPortal}</span>
          </button>
        </div>
      </nav>

      {/* Account Footer */}
      <div className="border-t border-slate-200/70 p-4 dark:border-white/10">
        {profile ? (
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-500/15 text-sm font-bold text-teal-700 dark:bg-teal-400/15 dark:text-teal-300">
                {getInitials(profile.full_name)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                  {profile.full_name}
                </p>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">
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
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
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
