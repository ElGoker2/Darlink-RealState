import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Home,
  LifeBuoy,
  Lock,
  LockOpen,
  LogIn,
  LogOut,
  MessageSquareWarning,
  Save,
  Send,
  ShieldCheck,
  User,
} from 'lucide-react';
import type {
  ChatMessage,
  ConversationRecord,
  ConversationStatus,
  Profile,
  SupportTicketRecord,
  SupportTicketStatus,
} from '../types/database';
import { usePreferences } from '../contexts/AppPreferencesContext';
import {
  CONVERSATION_STATUS_LABELS_I18N,
  getDict,
  SUPPORT_STATUS_LABELS_I18N,
} from '../lib/i18n';
import {
  formatDateTimeLocalized,
  formatRelativeTimeLocalized,
} from '../lib/formatters';
import { formatAppError } from '../lib/normalizers';
import { inspectMessageAntiLeak } from '../lib/antiLeak';
import {
  fetchMessages,
  sendAdminMessage,
  setAdminJoined,
  subscribeConversationMessages,
  updateConversationStatus,
} from '../services/dashboardService';
import { ArchitecturalGlassBanner } from './user/ArchitecturalGlassBanner';

function getThreadSide(conv: ConversationRecord): 'buyer' | 'owner' {
  if (conv.counterparty_type === 'owner') {
    return 'owner';
  }
  if (conv.property?.owner_id && conv.buyer_id === conv.property.owner_id) {
    return 'owner';
  }
  return 'buyer';
}

function getIsolatedParticipantName(
  conv: ConversationRecord,
  side: 'buyer' | 'owner'
): string {
  if (side === 'owner') {
    if (conv.property?.owner_id && conv.buyer_id === conv.property.owner_id) {
      return conv.buyer?.full_name ?? '—';
    }
    if (
      conv.property?.owner_id &&
      conv.counterparty_id === conv.property.owner_id
    ) {
      return conv.counterparty?.full_name ?? '—';
    }
    return conv.counterparty?.full_name ?? conv.buyer?.full_name ?? '—';
  }
  return conv.buyer?.full_name ?? '—';
}

const ACTIVE_ACTIVITY_WINDOW_MS = 15 * 60 * 1000;

function isThreadRecentlyActive(conv: ConversationRecord): boolean {
  if (conv.status !== 'active') return false;
  if (conv.admin_joined) return true;
  const lastTs = Date.parse(conv.last_message_at);
  if (Number.isNaN(lastTs)) return false;
  return Date.now() - lastTs <= ACTIVE_ACTIVITY_WINDOW_MS;
}

interface LiveChatMonitorViewProps {
  conversations: ConversationRecord[];
  supportTickets: SupportTicketRecord[];
  profiles?: Profile[];
  isConfigured: boolean;
  isAdmin: boolean;
  adminId: string | null;
  focusedConversationId?: string | null;
  unreadViolationConversationIds?: string[];
  onClearFocus?: () => void;
  onMarkConversationNotificationsRead?: (conversationId: string) => Promise<void>;
  onConversationsUpdated: () => Promise<void>;
  onUpdateSupportTicket: (params: {
    ticketId: string;
    status: SupportTicketStatus;
    adminNotes?: string;
  }) => Promise<void>;
  onError: (msg: string) => void;
  onSuccess: (msg: string) => void;
}

export function LiveChatMonitorView({
  conversations,
  supportTickets,
  profiles = [],
  isConfigured,
  isAdmin,
  adminId,
  focusedConversationId,
  unreadViolationConversationIds = [],
  onClearFocus,
  onMarkConversationNotificationsRead,
  onConversationsUpdated,
  onUpdateSupportTicket,
  onError,
  onSuccess,
}: LiveChatMonitorViewProps) {
  const { locale } = usePreferences();
  const t = getDict(locale);

  const [viewTab, setViewTab] = useState<'chats' | 'tickets'>('chats');
  const [threadScope, setThreadScope] = useState<'all' | 'buyer' | 'owner'>('all');
  const [filter, setFilter] = useState<'all' | 'violations' | ConversationStatus>(
    'all'
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [composer, setComposer] = useState('');
  const [sending, setSending] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [togglingJoin, setTogglingJoin] = useState(false);
  const [clearingViolation, setClearingViolation] = useState(false);
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const unreadViolationSet = useMemo(
    () => new Set(unreadViolationConversationIds),
    [unreadViolationConversationIds]
  );

  // Support tickets state
  const [ticketDrafts, setTicketDrafts] = useState<
    Record<string, { status: SupportTicketStatus; adminNotes: string }>
  >({});
  const [savingTicketId, setSavingTicketId] = useState<string | null>(null);

  const [testInput, setTestInput] = useState('');
  const testResult = useMemo(
    () => (testInput.trim() ? inspectMessageAntiLeak(testInput, locale) : null),
    [testInput, locale]
  );

  const openTicketsCount = useMemo(
    () =>
      supportTickets.filter(
        (tk) => tk.status === 'open' || tk.status === 'in_progress'
      ).length,
    [supportTickets]
  );

  const scopeCounts = useMemo(() => {
    let buyer = 0;
    let owner = 0;
    for (const conv of conversations) {
      if (getThreadSide(conv) === 'owner') owner += 1;
      else buyer += 1;
    }
    return { all: conversations.length, buyer, owner };
  }, [conversations]);

  const scopeConversations = useMemo(
    () =>
      threadScope === 'all'
        ? conversations
        : conversations.filter((conv) => getThreadSide(conv) === threadScope),
    [conversations, threadScope]
  );

  const filterCounts = useMemo(
    () => ({
      all: scopeConversations.length,
      violations: scopeConversations.filter((c) => c.has_violation).length,
      active: scopeConversations.filter((c) => c.status === 'active').length,
      closed_by_admin: scopeConversations.filter(
        (c) => c.status === 'closed_by_admin'
      ).length,
    }),
    [scopeConversations]
  );

  const filteredConversations = useMemo(() => {
    return scopeConversations.filter((conv) => {
      if (filter === 'all') return true;
      if (filter === 'violations') return conv.has_violation;
      return conv.status === filter;
    });
  }, [scopeConversations, filter]);

  const selected = useMemo(
    () =>
      (selectedId ? conversations.find((c) => c.id === selectedId) : null) ??
      filteredConversations[0] ??
      null,
    [conversations, filteredConversations, selectedId]
  );

  const handleSelectConversation = (convId: string) => {
    setSelectedId(convId);
    const target = conversations.find((c) => c.id === convId);
    if (
      target &&
      (target.has_violation || unreadViolationSet.has(target.id))
    ) {
      void onMarkConversationNotificationsRead?.(convId);
    }
  };

  useEffect(() => {
    if (!focusedConversationId) return;
    setViewTab('chats');
    setThreadScope('all');
    setFilter('all');
    setSelectedId(focusedConversationId);
    void onMarkConversationNotificationsRead?.(focusedConversationId);
    onClearFocus?.();
  }, [focusedConversationId, onClearFocus, onMarkConversationNotificationsRead]);

  useEffect(() => {
    if (!selected?.id || !isConfigured || !isAdmin || viewTab !== 'chats') {
      setMessages([]);
      return;
    }

    let active = true;
    setLoadingMessages(true);
    fetchMessages(selected.id)
      .then((rows) => {
        if (!active) return;
        setMessages(rows);
        const isExplicitlySelected = selectedId === selected.id;
        if (
          (isExplicitlySelected || filter !== 'violations') &&
          (selected.has_violation || unreadViolationSet.has(selected.id))
        ) {
          if (!isExplicitlySelected) {
            setSelectedId(selected.id);
          }
          void onMarkConversationNotificationsRead?.(selected.id);
        }
      })
      .catch((err) => {
        if (active) {
          console.error('[admin-chat] failed to load messages:', err);
          onError(formatAppError(err, 'Failed to load messages'));
        }
      })
      .finally(() => {
        if (active) setLoadingMessages(false);
      });

    const channel = subscribeConversationMessages(selected.id, {
      onMessageInsert: (newMsg) => {
        setMessages((prev) => {
          if (prev.some((m) => m.id === newMsg.id)) return prev;
          return [...prev, newMsg];
        });
      },
      onMessageUpdate: (updated) => {
        setMessages((prev) =>
          prev.map((m) => (m.id === updated.id ? { ...m, ...updated } : m))
        );
      },
    });

    return () => {
      active = false;
      void channel?.unsubscribe();
    };
  }, [selected?.id, isConfigured, isAdmin, viewTab, onError]);

  useEffect(() => {
    const el = messagesContainerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [selected?.id, messages.length, loadingMessages]);

  const handleClearViolation = async () => {
    if (!selected || !isAdmin || clearingViolation) return;
    setClearingViolation(true);
    try {
      await onMarkConversationNotificationsRead?.(selected.id);
      onSuccess(t.chats.violationReviewedSuccess);
    } finally {
      setClearingViolation(false);
    }
  };

  const handleStatusChange = async (status: ConversationStatus) => {
    if (!selected || !isAdmin || updatingStatus) return;
    setUpdatingStatus(true);
    try {
      await updateConversationStatus(selected.id, status);
      if (
        status === 'closed_by_admin' ||
        selected.has_violation ||
        unreadViolationSet.has(selected.id)
      ) {
        await onMarkConversationNotificationsRead?.(selected.id);
      }
      await onConversationsUpdated();
      onSuccess(CONVERSATION_STATUS_LABELS_I18N[locale][status]);
    } catch (err) {
      console.error('[admin-chat] failed to update status:', err);
      onError(formatAppError(err, 'Failed to update conversation status'));
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleToggleAdminJoin = async () => {
    if (!selected || !adminId || !isAdmin || togglingJoin) return;
    const nextJoined = !selected.admin_joined;
    setTogglingJoin(true);
    try {
      await setAdminJoined({
        conversationId: selected.id,
        adminId,
        joined: nextJoined,
      });
      if (selected.has_violation || unreadViolationSet.has(selected.id)) {
        await onMarkConversationNotificationsRead?.(selected.id);
      }
      await onConversationsUpdated();
      onSuccess(nextJoined ? t.chats.adminJoinedBadge : t.chats.leaveAdmin);
    } catch (err) {
      console.error('[admin-chat] failed to toggle admin join:', err);
      onError(formatAppError(err, 'Failed to update admin presence'));
    } finally {
      setTogglingJoin(false);
    }
  };

  const handleSendAdminReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!selected || !adminId || !composer.trim()) return;
    setSending(true);
    try {
      const inserted = await sendAdminMessage({
        conversationId: selected.id,
        adminId,
        body: composer,
      });
      setMessages((prev) => {
        if (prev.some((m) => m.id === inserted.id)) return prev;
        return [...prev, inserted];
      });
      setComposer('');
      if (selected.has_violation || unreadViolationSet.has(selected.id)) {
        await onMarkConversationNotificationsRead?.(selected.id);
      }
    } catch (err) {
      console.error('[admin-chat] failed to send message:', err);
      onError(formatAppError(err, 'Failed to send admin message'));
    } finally {
      setSending(false);
    }
  };

  const getTicketDraft = (ticket: SupportTicketRecord) => {
    return (
      ticketDrafts[ticket.id] ?? {
        status: ticket.status,
        adminNotes: ticket.admin_notes ?? '',
      }
    );
  };

  const handleSaveTicket = async (ticket: SupportTicketRecord) => {
    const draft = getTicketDraft(ticket);
    setSavingTicketId(ticket.id);
    try {
      await onUpdateSupportTicket({
        ticketId: ticket.id,
        status: draft.status,
        adminNotes: draft.adminNotes,
      });
      setTicketDrafts((prev) => {
        if (!(ticket.id in prev)) return prev;
        const next = { ...prev };
        delete next[ticket.id];
        return next;
      });
      onSuccess(t.chats.ticketUpdated);
    } catch (err) {
      console.error('[admin-tickets] failed to update ticket:', err);
      onError(formatAppError(err, 'Failed to update support ticket'));
    } finally {
      setSavingTicketId(null);
    }
  };

  const getTicketStatusPillClass = (status: SupportTicketStatus) => {
    if (status === 'resolved') {
      return 'border-emerald-400/30 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300';
    }
    if (status === 'in_progress') {
      return 'border-sky-400/30 bg-sky-500/12 text-sky-700 dark:text-sky-300';
    }
    if (status === 'closed') {
      return 'border-slate-400/30 bg-slate-500/12 text-slate-600 dark:text-slate-300';
    }
    return 'border-amber-400/30 bg-amber-500/12 text-amber-700 dark:text-amber-300';
  };

  return (
    <div className="space-y-6">
      {/* Top switch between Monitored Chats and Support Tickets */}
      <div className="glass-subtle inline-flex items-center gap-1 p-1.5">
        <button
          type="button"
          onClick={() => setViewTab('chats')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-all whitespace-nowrap ${
            viewTab === 'chats'
              ? 'nav-pill-active'
              : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
          }`}
        >
          <MessageSquareWarning className="h-3.5 w-3.5" />
          <span>{t.chats.viewTabChats}</span>
          <span className="font-mono text-[11px] tabular-nums opacity-80">
            {conversations.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setViewTab('tickets')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-all whitespace-nowrap ${
            viewTab === 'tickets'
              ? 'nav-pill-active'
              : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
          }`}
        >
          <LifeBuoy className="h-3.5 w-3.5" />
          <span>{t.chats.viewTabTickets}</span>
          {openTicketsCount > 0 && (
            <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-amber-800 dark:text-amber-200">
              {openTicketsCount}
            </span>
          )}
        </button>
      </div>

      {viewTab === 'tickets' ? (
        <div className="space-y-4">
          {supportTickets.length === 0 ? (
            <div className="glass-panel flex flex-col items-center justify-center px-6 py-14 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--color-surface-tint)] text-[var(--color-primary)]">
                <LifeBuoy className="h-5 w-5" />
              </div>
              <p className="mt-4 text-sm font-medium text-[var(--color-text-secondary)]">
                {t.chats.ticketsEmpty}
              </p>
            </div>
          ) : (
            <div className="grid max-h-[calc(100vh-260px)] grid-cols-1 gap-4 overflow-y-auto pe-1">
              {supportTickets.map((ticket) => {
                const draft = getTicketDraft(ticket);
                const saving = savingTicketId === ticket.id;
                return (
                  <div key={ticket.id} className="glass-panel space-y-4 p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#DCE7F5]/85 pb-3 dark:border-white/10">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={`status-pill ${getTicketStatusPillClass(
                              ticket.status
                            )}`}
                          >
                            {SUPPORT_STATUS_LABELS_I18N[locale][ticket.status]}
                          </span>
                          <span className="tabular-nums text-[#3A5780] dark:text-slate-400">
                            {formatDateTimeLocalized(ticket.created_at, locale)}
                          </span>
                        </div>
                        <h3 className="text-base font-bold text-[#0F2D5C] dark:text-white">
                          {ticket.subject}
                        </h3>
                        <p className="text-xs text-[#3A5780] dark:text-slate-400">
                          {ticket.user?.full_name ?? '—'}
                          {ticket.user?.email ? ` · ${ticket.user.email}` : ''}
                        </p>
                      </div>

                      {ticket.property && (
                        <div className="glass-subtle inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-[var(--color-text-primary)]">
                          <Building2 className="h-3.5 w-3.5 text-[var(--color-secondary)]" />
                          <span>
                            {ticket.property.title} ({ticket.property.city})
                          </span>
                        </div>
                      )}
                    </div>

                    <p className="rounded-xl bg-[var(--color-surface-tint)]/70 px-4 py-3 text-sm leading-relaxed text-[var(--color-text-primary)] whitespace-pre-wrap">
                      {ticket.message}
                    </p>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
                      <div className="space-y-1.5 sm:col-span-3">
                        <label className="block text-xs font-semibold text-[#0F2D5C] dark:text-slate-300">
                          {t.chats.ticketStatusLabel}
                        </label>
                        <select
                          value={draft.status}
                          disabled={!isAdmin || saving}
                          onChange={(e) =>
                            setTicketDrafts((prev) => ({
                              ...prev,
                              [ticket.id]: {
                                ...draft,
                                status: e.target.value as SupportTicketStatus,
                              },
                            }))
                          }
                          className="glass-input text-xs"
                        >
                          {(
                            [
                              'open',
                              'in_progress',
                              'resolved',
                              'closed',
                            ] as SupportTicketStatus[]
                          ).map((st) => (
                            <option key={st} value={st}>
                              {SUPPORT_STATUS_LABELS_I18N[locale][st]}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1.5 sm:col-span-7">
                        <label className="block text-xs font-semibold text-[#0F2D5C] dark:text-slate-300">
                          {t.chats.ticketReplyLabel}
                        </label>
                        <input
                          type="text"
                          disabled={!isAdmin || saving}
                          value={draft.adminNotes}
                          onChange={(e) =>
                            setTicketDrafts((prev) => ({
                              ...prev,
                              [ticket.id]: {
                                ...draft,
                                adminNotes: e.target.value,
                              },
                            }))
                          }
                          placeholder={t.chats.ticketReplyPlaceholder}
                          className="glass-input text-xs"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <button
                          type="button"
                          disabled={!isAdmin || saving}
                          onClick={() => void handleSaveTicket(ticket)}
                          className="glass-btn-primary w-full py-2.5 text-xs whitespace-nowrap"
                        >
                          <Save className="h-3.5 w-3.5" />
                          <span>
                            {saving ? t.common.saving : t.chats.saveTicketBtn}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <>
          <ArchitecturalGlassBanner
            hideBackgroundImage
            className="p-6 sm:p-8"
          >
            {/* Top Thread Separation Pills: All / Admin ↔ Buyer / Admin ↔ Property Owner */}
            <div className="mb-7 flex flex-col gap-5 border-b border-[#DCE7F5]/22 pb-6 lg:flex-row lg:items-center lg:justify-between">
              <div
                className="arch-glass-pill-group"
                role="tablist"
                aria-label={t.chats.viewTabChats}
              >
                {(
                  [
                    {
                      id: 'all',
                      label: t.chats.threadScopeAll,
                      count: scopeCounts.all,
                      icon: MessageSquareWarning,
                    },
                    {
                      id: 'buyer',
                      label: t.chats.threadScopeBuyer,
                      count: scopeCounts.buyer,
                      icon: User,
                    },
                    {
                      id: 'owner',
                      label: t.chats.threadScopeOwner,
                      count: scopeCounts.owner,
                      icon: Home,
                    },
                  ] as const
                ).map((scope) => {
                  const Icon = scope.icon;
                  const active = threadScope === scope.id;
                  return (
                    <button
                      key={scope.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setThreadScope(scope.id)}
                      className={
                        active ? 'arch-glass-pill-active' : 'arch-glass-pill'
                      }
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span>{scope.label}</span>
                      <span className="font-mono text-[10px] tabular-nums opacity-80">
                        {scope.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="arch-glass-pill-group">
                {(
                  [
                    { id: 'all', label: t.chats.tabs.all, count: filterCounts.all },
                    {
                      id: 'violations',
                      label: t.chats.tabs.violations,
                      count: filterCounts.violations,
                    },
                    {
                      id: 'active',
                      label: t.chats.tabs.active,
                      count: filterCounts.active,
                    },
                    {
                      id: 'closed_by_admin',
                      label: t.chats.tabs.closed_by_admin,
                      count: filterCounts.closed_by_admin,
                    },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={
                      filter === tab.id
                        ? 'arch-glass-pill-active px-2.5 py-1.5 text-[11px]'
                        : 'arch-glass-pill px-2.5 py-1.5 text-[11px]'
                    }
                  >
                    <span>{tab.label}</span>
                    <span className="font-mono text-[10px] tabular-nums opacity-80">
                      {tab.count}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {filteredConversations.length === 0 ? (
              <div className="arch-glass-subcard flex flex-col items-center justify-center px-6 py-16 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#DCE7F5]/35 bg-[#EBF2FA]/15 text-white">
                  <MessageSquareWarning className="h-5 w-5 text-[#93C5FD]" />
                </div>
                <h2 className="mt-4 font-display text-base font-bold text-white">
                  {t.chats.emptyTitle}
                </h2>
                <p className="mt-1.5 max-w-md text-sm text-[#EBF2FA]/82">
                  {!isConfigured
                    ? t.chats.emptyUnconfigured
                    : conversations.length > 0
                      ? t.chats.emptyFilteredScope
                      : t.chats.emptyReady}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-6 xl:h-[clamp(520px,calc(100vh-300px),680px)] xl:grid-cols-12 xl:items-stretch">
                {/* Separated Threads List (bounded internal scroll) */}
                <div className="arch-glass-subcard flex max-h-[300px] min-h-0 flex-col overflow-hidden xl:col-span-4 xl:h-full xl:max-h-none">
                  <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#DCE7F5]/20 bg-[#0A192F]/38 px-4 py-3 text-xs">
                    <span className="font-semibold text-white">
                      {threadScope === 'owner'
                        ? t.chats.threadScopeOwner
                        : threadScope === 'buyer'
                          ? t.chats.threadScopeBuyer
                          : t.chats.threadScopeAll}
                    </span>
                    <span className="rounded-full border border-[#DCE7F5]/25 bg-[#EBF2FA]/12 px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-[#EBF2FA]">
                      {filteredConversations.length}
                    </span>
                  </div>
                  <ul className="min-h-0 flex-1 divide-y divide-[#DCE7F5]/18 overflow-y-auto">
                    {filteredConversations.map((conv) => {
                      const isSelected = selected?.id === conv.id;
                      const side = getThreadSide(conv);
                      const isOwnerSide = side === 'owner';
                      const participantName = getIsolatedParticipantName(
                        conv,
                        side
                      );
                      return (
                        <li key={conv.id}>
                          <button
                            type="button"
                            onClick={() => handleSelectConversation(conv.id)}
                            className={`block w-full px-4 py-4 text-start transition-all ${
                              isSelected
                                ? 'bg-[#EBF2FA]/22 shadow-[inset_3px_0_0_0_#FFFFFF]'
                                : 'hover:bg-[#EBF2FA]/12'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span
                                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${
                                  isOwnerSide
                                    ? 'border-amber-300/45 bg-amber-400/20 text-amber-100'
                                    : 'border-[#93C5FD]/45 bg-[#1D56A3]/45 text-[#EBF2FA]'
                                }`}
                              >
                                {isOwnerSide ? (
                                  <Home className="h-3 w-3 shrink-0" />
                                ) : (
                                  <User className="h-3 w-3 shrink-0" />
                                )}
                                <span>
                                  {isOwnerSide
                                    ? t.chats.roleBadgeOwner
                                    : t.chats.roleBadgeBuyer}
                                </span>
                              </span>
                              <span className="tabular-nums text-[#EBF2FA]/70">
                                {formatRelativeTimeLocalized(
                                  conv.last_message_at,
                                  locale
                                )}
                              </span>
                            </div>

                            {/* Property Context Pill */}
                            <div className="mt-2 inline-flex max-w-full items-center gap-1.5 rounded-lg border border-[#DCE7F5]/22 bg-[#0A192F]/32 px-2.5 py-1 text-[11px] font-medium text-[#EBF2FA]">
                              <Building2 className="h-3 w-3 shrink-0 text-[#93C5FD]" />
                              <span className="truncate">
                                {conv.property?.title ?? '—'}
                                {conv.property?.city
                                  ? ` · ${conv.property.city}`
                                  : ''}
                              </span>
                            </div>

                            <p className="mt-2 truncate text-xs font-semibold text-white">
                              {participantName ?? '—'}
                            </p>

                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              {(() => {
                                const isLive = isThreadRecentlyActive(conv);
                                return (
                                  <span
                                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${
                                      conv.status === 'closed_by_admin'
                                        ? 'border-red-300/45 bg-red-500/25 text-red-100'
                                        : isLive
                                          ? 'border-emerald-300/45 bg-emerald-500/22 text-emerald-100'
                                          : 'border-[#DCE7F5]/30 bg-[#EBF2FA]/12 text-[#EBF2FA]/85'
                                    }`}
                                  >
                                    {conv.status === 'active' && (
                                      <span
                                        className={`h-1.5 w-1.5 rounded-full ${
                                          isLive ? 'bg-emerald-300' : 'bg-[#93C5FD]/70'
                                        }`}
                                        aria-hidden="true"
                                      />
                                    )}
                                    <span>
                                      {conv.status === 'closed_by_admin'
                                        ? CONVERSATION_STATUS_LABELS_I18N[locale].closed_by_admin
                                        : CONVERSATION_STATUS_LABELS_I18N[locale].active}
                                    </span>
                                  </span>
                                );
                              })()}
                              {conv.has_violation && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-red-300/45 bg-red-500/28 px-2 py-0.5 text-[10px] font-semibold text-red-100">
                                  <AlertTriangle className="h-3 w-3" />
                                  <span>{t.chats.violationBadge}</span>
                                  {(conv.violation_count ?? 0) > 1 && (
                                    <span className="font-mono tabular-nums">
                                      ({conv.violation_count})
                                    </span>
                                  )}
                                </span>
                              )}
                              {conv.admin_joined && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-[#DCE7F5]/35 bg-[#EBF2FA]/15 px-2 py-0.5 text-[10px] font-semibold text-white">
                                  <ShieldCheck className="h-3 w-3 text-[#93C5FD]" />
                                  {t.chats.adminJoinedBadge}
                                </span>
                              )}
                            </div>
                            {conv.has_violation &&
                              conv.violation_senders &&
                              conv.violation_senders.length > 0 && (
                                <p className="mt-1.5 truncate text-[10px] font-medium text-red-200/95">
                                  {conv.violation_senders
                                    .map((s) => s.name)
                                    .join('، ')}
                                </p>
                              )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                {/* Live Chat Panel (bounded height, internal scroll, pinned bottom composer) */}
                {selected && (() => {
                  const selectedSide = getThreadSide(selected);
                  const selectedIsOwner = selectedSide === 'owner';
                  const isolatedParticipantName = getIsolatedParticipantName(
                    selected,
                    selectedSide
                  );
                  return (
                    <div className="arch-glass-subcard flex h-[520px] min-h-0 flex-col overflow-hidden xl:col-span-8 xl:h-full">
                      <div className="flex shrink-0 flex-wrap items-start justify-between gap-3 border-b border-[#DCE7F5]/22 bg-[#0A192F]/38 px-5 py-4">
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${
                                selectedIsOwner
                                  ? 'border-amber-300/45 bg-amber-400/20 text-amber-100'
                                  : 'border-[#93C5FD]/45 bg-[#1D56A3]/45 text-[#EBF2FA]'
                              }`}
                            >
                              {selectedIsOwner ? (
                                <Home className="h-3 w-3 shrink-0" />
                              ) : (
                                <User className="h-3 w-3 shrink-0" />
                              )}
                              <span>
                                {selectedIsOwner
                                  ? t.chats.roleBadgeOwner
                                  : t.chats.roleBadgeBuyer}
                              </span>
                            </span>
                            <span className="inline-flex max-w-full items-center gap-1 rounded-full border border-[#DCE7F5]/25 bg-[#EBF2FA]/12 px-2.5 py-0.5 text-[10px] font-medium text-[#EBF2FA]">
                              <Building2 className="h-3 w-3 shrink-0 text-[#93C5FD]" />
                              <span className="truncate">
                                {selected.property?.title ?? '—'}
                                {selected.property?.city
                                  ? ` · ${selected.property.city}`
                                  : ''}
                              </span>
                            </span>
                          </div>
                          <p className="text-xs text-[#EBF2FA]/90">
                            <span className="font-semibold text-white">
                              {isolatedParticipantName}
                            </span>{' '}
                            ↔{' '}
                            <span className="font-semibold text-[#BFDBFE]">
                              {t.chats.adminLabel}
                            </span>
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={!isAdmin || togglingJoin}
                            onClick={() => void handleToggleAdminJoin()}
                            className="arch-glass-btn-secondary py-1.5 px-3 text-xs whitespace-nowrap"
                          >
                            {selected.admin_joined ? (
                              <>
                                <LogOut className="h-3.5 w-3.5" />
                                <span>{t.chats.leaveAdmin}</span>
                              </>
                            ) : (
                              <>
                                <LogIn className="h-3.5 w-3.5" />
                                <span>{t.chats.joinAdmin}</span>
                              </>
                            )}
                          </button>

                          {selected.status === 'closed_by_admin' ? (
                            <button
                              type="button"
                              disabled={!isAdmin || updatingStatus}
                              onClick={() => void handleStatusChange('active')}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300/55 bg-emerald-500/28 px-3 py-1.5 text-xs font-bold text-emerald-50 hover:bg-emerald-500/40 disabled:opacity-50 whitespace-nowrap"
                            >
                              <LockOpen className="h-3.5 w-3.5" />
                              <span>{t.chats.reopen}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={!isAdmin || updatingStatus}
                              onClick={() =>
                                void handleStatusChange('closed_by_admin')
                              }
                              className="inline-flex items-center gap-1.5 rounded-xl border border-red-300/45 bg-red-500/22 px-3 py-1.5 text-xs font-semibold text-red-100 hover:bg-red-500/32 disabled:opacity-50 whitespace-nowrap"
                            >
                              <Lock className="h-3.5 w-3.5" />
                              <span>{t.chats.closeFinal}</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {(selected.has_violation ||
                        messages.some((m) => m.is_flagged || m.is_blocked)) && (
                        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-red-300/35 bg-red-500/22 px-5 py-3 text-xs text-red-50">
                          <div className="flex min-w-0 items-start gap-2.5">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-200" />
                            <div className="min-w-0 space-y-0.5">
                              <p className="font-semibold">
                                {t.chats.violationAlertBanner}{' '}
                                {selected.violation_senders &&
                                selected.violation_senders.length > 0
                                  ? selected.violation_senders
                                      .map((s) => s.name)
                                      .join('، ')
                                  : isolatedParticipantName}
                              </p>
                              {selected.violation_senders?.[0]?.reason && (
                                <p className="text-[11px] text-red-100/90">
                                  {selected.violation_senders[0].reason}
                                </p>
                              )}
                            </div>
                          </div>
                          {(selected.has_violation ||
                            unreadViolationSet.has(selected.id)) && (
                            <button
                              type="button"
                              disabled={!isAdmin || clearingViolation}
                              onClick={() => void handleClearViolation()}
                              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-emerald-300/45 bg-emerald-500/25 px-2.5 py-1 text-[11px] font-semibold text-emerald-50 transition-colors hover:bg-emerald-500/38 disabled:opacity-50 whitespace-nowrap"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>{t.chats.markViolationReviewed}</span>
                            </button>
                          )}
                        </div>
                      )}

                      <div
                        ref={messagesContainerRef}
                        className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 sm:p-6"
                      >
                        {loadingMessages ? (
                          <p className="py-10 text-center text-xs text-[#EBF2FA]/80">
                            {t.common.loading}
                          </p>
                        ) : messages.length === 0 ? (
                          <p className="py-10 text-center text-xs text-[#EBF2FA]/75">
                            {t.chats.noMessages}
                          </p>
                        ) : (
                          messages.map((msg) => {
                            const isAdminMsg = msg.sender_role === 'admin';
                            const resolvedSenderName =
                              msg.sender?.full_name ||
                              (msg.sender_id === selected.buyer_id
                                ? selected.buyer?.full_name
                                : msg.sender_id === selected.counterparty_id
                                  ? selected.counterparty?.full_name
                                  : undefined) ||
                              profiles.find((p) => p.id === msg.sender_id)
                                ?.full_name ||
                              isolatedParticipantName;
                            const senderLabel = isAdminMsg
                              ? t.chats.adminLabel
                              : selectedIsOwner
                                ? `${resolvedSenderName} (${t.chats.owner})`
                                : resolvedSenderName;
                            return (
                              <div
                                key={msg.id}
                                className={`max-w-[85%] rounded-2xl border px-4 py-3 text-sm backdrop-blur-md ${
                                  msg.is_flagged || msg.is_blocked
                                    ? 'me-auto border-red-300/45 bg-red-500/25 text-red-50'
                                    : isAdminMsg
                                      ? 'ms-auto border-[#DCE7F5]/90 bg-gradient-to-br from-white to-[#EBF2FA] text-[#0A192F] shadow-md'
                                      : 'me-auto border-[#DCE7F5]/30 bg-[#EBF2FA]/14 text-white'
                                }`}
                              >
                                <div className="mb-1 flex items-center justify-between gap-4 text-[11px] opacity-80">
                                  <span className="font-semibold">
                                    {senderLabel}
                                  </span>
                                  <span className="tabular-nums">
                                    {formatRelativeTimeLocalized(
                                      msg.created_at,
                                      locale
                                    )}
                                  </span>
                                </div>
                                <p className="leading-relaxed whitespace-pre-wrap">
                                  {msg.body}
                                </p>
                                {(msg.is_flagged || msg.is_blocked) && (
                                  <p className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-red-100">
                                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                    <span>
                                      {msg.flag_reason || t.chats.violationBadge}
                                    </span>
                                  </p>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>

                      <form
                        onSubmit={handleSendAdminReply}
                        className="mt-auto flex shrink-0 items-center gap-3 border-t border-[#DCE7F5]/22 bg-[#0A192F]/40 p-4 sm:p-5"
                      >
                        <input
                          type="text"
                          value={composer}
                          disabled={!isAdmin || sending}
                          onChange={(e) => setComposer(e.target.value)}
                          placeholder={t.chats.adminReplyPlaceholder}
                          className="arch-glass-input flex-1"
                        />
                        <button
                          type="submit"
                          disabled={!isAdmin || sending || !composer.trim()}
                          className="arch-glass-btn-primary px-6 py-3 text-xs whitespace-nowrap"
                        >
                          <Send className="h-3.5 w-3.5" />
                          <span>{t.chats.send}</span>
                        </button>
                      </form>
                    </div>
                  );
                })()}
              </div>
            )}

            <p className="mt-4 text-center text-[11px] text-[#EBF2FA]/75 sm:text-start">
              {t.chats.hint}
            </p>
          </ArchitecturalGlassBanner>

          {/* Anti-Leak Tester */}
          <div className="glass-panel p-6">
            <div className="space-y-1">
              <h3 className="font-display text-base font-semibold text-[#0F2D5C] dark:text-white">
                {t.chats.testerTitle}
              </h3>
              <p className="text-xs text-[#3A5780] dark:text-slate-400">
                {t.chats.testerDesc}
              </p>
            </div>

            <div className="mt-4 flex flex-col gap-3 sm:flex-row">
              <input
                type="text"
                value={testInput}
                onChange={(e) => setTestInput(e.target.value)}
                placeholder={t.chats.testerPlaceholder}
                className="glass-input flex-1"
              />
              {testInput && (
                <button
                  type="button"
                  onClick={() => setTestInput('')}
                  className="glass-btn-secondary whitespace-nowrap"
                >
                  {t.common.clear}
                </button>
              )}
            </div>

            {testResult && (
              <div
                className={`mt-4 rounded-xl border px-4 py-3 text-sm ${
                  testResult.isFlagged
                    ? 'border-red-400/35 bg-red-500/12 text-red-900 dark:text-red-200'
                    : 'border-emerald-400/35 bg-emerald-500/12 text-emerald-900 dark:text-emerald-200'
                }`}
              >
                {testResult.isFlagged ? (
                  <div className="space-y-1.5">
                    <p className="flex items-center gap-2 font-semibold">
                      <AlertTriangle className="h-4 w-4 text-red-600 dark:text-red-300" />
                      <span>{t.chats.testerFlagged}</span>
                    </p>
                    <ul className="list-inside list-disc text-xs">
                      {testResult.reasons.map((reason) => (
                        <li key={reason}>{reason}</li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="flex items-center gap-2 font-medium">
                    <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-300" />
                    <span>{t.chats.testerSafe}</span>
                  </p>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
