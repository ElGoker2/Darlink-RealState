import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Building2,
  CheckCheck,
  UserPlus,
} from 'lucide-react';
import type {
  DashboardSection,
  NotificationRecord,
  NotificationType,
} from '../types/database';
import { usePreferences } from '../contexts/AppPreferencesContext';
import { getDict, NOTIFICATION_TYPE_LABELS_I18N } from '../lib/i18n';
import {
  formatDateTimeLocalized,
  formatRelativeTimeLocalized,
} from '../lib/formatters';

interface NotificationsViewProps {
  notifications: NotificationRecord[];
  isConfigured: boolean;
  isAdmin: boolean;
  onMarkRead: (id: string) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onOpenEntity?: (item: NotificationRecord) => void;
  onNavigate: (section: DashboardSection) => void;
}

export function NotificationsView({
  notifications,
  isConfigured,
  isAdmin,
  onMarkRead,
  onMarkAllRead,
  onOpenEntity,
  onNavigate,
}: NotificationsViewProps) {
  const { locale } = usePreferences();
  const t = getDict(locale);
  const [filter, setFilter] = useState<NotificationType | 'all'>('all');

  const counts = useMemo(() => {
    return {
      unread: notifications.filter((n) => !n.is_read).length,
      signups: notifications.filter((n) => n.type === 'new_signup').length,
      properties: notifications.filter((n) => n.type === 'property_pending')
        .length,
      violations: notifications.filter((n) => n.type === 'chat_violation')
        .length,
    };
  }, [notifications]);

  const filtered = useMemo(() => {
    if (filter === 'all') return notifications;
    return notifications.filter((item) => item.type === filter);
  }, [notifications, filter]);

  const renderIcon = (type: NotificationType) => {
    if (type === 'chat_violation') {
      return <AlertTriangle className="h-4 w-4 text-red-600 dark:text-red-400" />;
    }
    if (type === 'property_pending') {
      return <Building2 className="h-4 w-4 text-amber-600 dark:text-amber-400" />;
    }
    if (type === 'new_signup') {
      return <UserPlus className="h-4 w-4 text-[var(--color-secondary)]" />;
    }
    return <Bell className="h-4 w-4 text-[var(--color-text-secondary)]" />;
  };

  const handleOpenEntity = (item: NotificationRecord) => {
    if (!item.is_read) void onMarkRead(item.id);
    if (onOpenEntity && (item.reference_id || item.entity_id)) {
      onOpenEntity(item);
      return;
    }
    if (item.entity_type === 'property') onNavigate('properties');
    else if (item.entity_type === 'conversation') onNavigate('chats');
    else if (item.entity_type === 'profile') onNavigate('users');
  };

  const filterTabs: Array<{
    id: NotificationType | 'all';
    label: string;
    count: number;
  }> = [
    { id: 'all', label: t.notifications.tabs.all, count: notifications.length },
    {
      id: 'new_signup',
      label: t.notifications.tabs.new_signup,
      count: counts.signups,
    },
    {
      id: 'property_pending',
      label: t.notifications.tabs.property_pending,
      count: counts.properties,
    },
    {
      id: 'chat_violation',
      label: t.notifications.tabs.chat_violation,
      count: counts.violations,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Frosted KPI Glass Strip */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[
          {
            label: t.notifications.unread,
            value: counts.unread,
            accent: 'text-[var(--color-primary)]',
          },
          {
            label: t.notifications.signups,
            value: counts.signups,
            accent: 'text-[var(--color-text-primary)]',
          },
          {
            label: t.notifications.pendingProps,
            value: counts.properties,
            accent: 'text-amber-600 dark:text-amber-300',
          },
          {
            label: t.notifications.violations,
            value: counts.violations,
            accent: 'text-red-600 dark:text-red-300',
          },
        ].map((card) => (
          <div key={card.label} className="glass-panel p-5">
            <p className="text-xs font-medium text-[var(--color-text-secondary)]">
              {card.label}
            </p>
            <p
              className={`mt-2 font-mono text-3xl font-semibold tabular-nums ${card.accent}`}
            >
              {card.value}
            </p>
          </div>
        ))}
      </div>

      {/* Filters & action bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="glass-subtle flex flex-wrap items-center gap-1 p-1">
          {filterTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-all whitespace-nowrap ${
                filter === tab.id
                  ? 'nav-pill-active'
                  : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
              }`}
            >
              <span>{tab.label}</span>
              <span className="font-mono text-[11px] tabular-nums opacity-75">
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        {counts.unread > 0 && isAdmin && (
          <button
            type="button"
            onClick={() => void onMarkAllRead()}
            className="glass-btn-secondary self-start sm:self-auto whitespace-nowrap"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            <span>{t.notifications.markAllRead}</span>
          </button>
        )}
      </div>

      {/* Feed list */}
      <div className="glass-panel overflow-hidden">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--color-surface-tint)] text-[var(--color-primary)]">
              <Bell className="h-5 w-5" />
            </div>
            <h2 className="mt-4 font-display text-base font-semibold text-[var(--color-text-primary)]">
              {t.notifications.emptyTitle}
            </h2>
            <p className="mt-1.5 max-w-md text-sm text-[var(--color-text-secondary)]">
              {!isConfigured
                ? t.notifications.emptyUnconfigured
                : !isAdmin
                  ? t.notifications.emptyAdmin
                  : t.notifications.emptyReady}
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
          <ul className="divide-y divide-[var(--color-border-subtle)]">
            {filtered.map((item) => (
              <li
                key={item.id}
                className={`flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-[var(--color-surface-tint)]/60 sm:flex-row sm:items-center sm:justify-between ${
                  item.is_read ? '' : 'bg-[var(--color-surface-tint)]/75'
                }`}
              >
                <div className="flex min-w-0 items-start gap-3.5">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-card)]">
                    {renderIcon(item.type)}
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`status-pill ${
                          item.type === 'chat_violation'
                            ? 'border-red-400/30 bg-red-500/12 text-red-700 dark:text-red-300'
                            : item.type === 'property_pending'
                              ? 'border-amber-400/30 bg-amber-500/12 text-amber-700 dark:text-amber-300'
                              : 'border-[var(--color-border-subtle)] bg-[var(--color-surface-tint)] text-[var(--color-primary)] dark:text-[#93C5FD]'
                        }`}
                      >
                        {NOTIFICATION_TYPE_LABELS_I18N[locale][item.type]}
                      </span>
                      <span className="tabular-nums text-[var(--color-text-muted)]">
                        {formatRelativeTimeLocalized(item.created_at, locale)}
                      </span>
                      <span className="hidden tabular-nums text-[var(--color-text-muted)] sm:inline">
                        {formatDateTimeLocalized(item.created_at, locale)}
                      </span>
                      {!item.is_read && (
                        <span className="status-pill border-emerald-400/30 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300">
                          {t.notifications.newTag}
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">
                      {item.title}
                    </h3>
                    <p className="text-sm text-[var(--color-text-secondary)]">
                      {item.body || item.message}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                  {(item.reference_id || item.entity_id || item.entity_type) && (
                    <button
                      type="button"
                      onClick={() => handleOpenEntity(item)}
                      className="glass-btn-secondary py-1.5 text-xs whitespace-nowrap"
                    >
                      {t.notifications.openItem}
                    </button>
                  )}
                  {!item.is_read && (
                    <button
                      type="button"
                      onClick={() => void onMarkRead(item.id)}
                      className="rounded-xl px-2.5 py-1.5 text-xs font-semibold text-[var(--color-secondary)] hover:bg-[var(--color-surface-tint)] whitespace-nowrap"
                    >
                      {t.notifications.markRead}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
