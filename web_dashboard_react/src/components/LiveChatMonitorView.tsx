import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Building2,
  LifeBuoy,
  Lock,
  LockOpen,
  LogIn,
  LogOut,
  MessageSquareWarning,
  PauseCircle,
  PlayCircle,
  Save,
  Send,
  ShieldCheck,
} from 'lucide-react';
import type {
  ChatMessage,
  ConversationRecord,
  ConversationStatus,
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

interface LiveChatMonitorViewProps {
  conversations: ConversationRecord[];
  supportTickets: SupportTicketRecord[];
  isConfigured: boolean;
  isAdmin: boolean;
  adminId: string | null;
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
  isConfigured,
  isAdmin,
  adminId,
  onConversationsUpdated,
  onUpdateSupportTicket,
  onError,
  onSuccess,
}: LiveChatMonitorViewProps) {
  const { locale } = usePreferences();
  const t = getDict(locale);

  const [viewTab, setViewTab] = useState<'chats' | 'tickets'>('chats');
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

  const filteredConversations = useMemo(() => {
    return conversations.filter((conv) => {
      if (filter === 'all') return true;
      if (filter === 'violations') return conv.has_violation;
      return conv.status === filter;
    });
  }, [conversations, filter]);

  const selected = useMemo(
    () =>
      filteredConversations.find((c) => c.id === selectedId) ??
      filteredConversations[0] ??
      null,
    [filteredConversations, selectedId]
  );

  useEffect(() => {
    if (!selected?.id || !isConfigured || !isAdmin || viewTab !== 'chats') {
      setMessages([]);
      return;
    }

    let active = true;
    setLoadingMessages(true);
    fetchMessages(selected.id)
      .then((rows) => {
        if (active) setMessages(rows);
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

    const channel = subscribeConversationMessages(selected.id, (newMsg) => {
      setMessages((prev) => {
        if (prev.some((m) => m.id === newMsg.id)) return prev;
        return [...prev, newMsg];
      });
    });

    return () => {
      active = false;
      void channel?.unsubscribe();
    };
  }, [selected?.id, isConfigured, isAdmin, viewTab, onError]);

  const handleStatusChange = async (status: ConversationStatus) => {
    if (!selected || !isAdmin || updatingStatus) return;
    setUpdatingStatus(true);
    try {
      await updateConversationStatus(selected.id, status);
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
              ? 'bg-gradient-to-l from-teal-600 to-emerald-600 text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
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
              ? 'bg-gradient-to-l from-indigo-600 to-sky-600 text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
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
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/12 text-indigo-600 dark:text-indigo-300">
                <LifeBuoy className="h-5 w-5" />
              </div>
              <p className="mt-4 text-sm font-medium text-slate-600 dark:text-slate-300">
                {t.chats.ticketsEmpty}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {supportTickets.map((ticket) => {
                const draft = getTicketDraft(ticket);
                const saving = savingTicketId === ticket.id;
                return (
                  <div key={ticket.id} className="glass-panel space-y-4 p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200/60 pb-3 dark:border-white/10">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={`status-pill ${getTicketStatusPillClass(
                              ticket.status
                            )}`}
                          >
                            {SUPPORT_STATUS_LABELS_I18N[locale][ticket.status]}
                          </span>
                          <span className="tabular-nums text-slate-500 dark:text-slate-400">
                            {formatDateTimeLocalized(ticket.created_at, locale)}
                          </span>
                        </div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">
                          {ticket.subject}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {ticket.user?.full_name ?? '—'}
                          {ticket.user?.email ? ` · ${ticket.user.email}` : ''}
                        </p>
                      </div>

                      {ticket.property && (
                        <div className="glass-subtle inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200">
                          <Building2 className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                          <span>
                            {ticket.property.title} ({ticket.property.city})
                          </span>
                        </div>
                      )}
                    </div>

                    <p className="rounded-xl bg-white/45 px-4 py-3 text-sm leading-relaxed text-slate-800 whitespace-pre-wrap dark:bg-slate-900/45 dark:text-slate-200">
                      {ticket.message}
                    </p>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
                      <div className="space-y-1.5 sm:col-span-3">
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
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
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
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
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="glass-subtle flex flex-wrap items-center gap-1 p-1">
              {[
                { id: 'all', label: t.chats.tabs.all },
                { id: 'violations', label: t.chats.tabs.violations },
                { id: 'active', label: t.chats.tabs.active },
                { id: 'paused', label: t.chats.tabs.paused },
                { id: 'closed_by_admin', label: t.chats.tabs.closed_by_admin },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id as typeof filter)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-all whitespace-nowrap ${
                    filter === tab.id
                      ? 'bg-gradient-to-l from-teal-600 to-emerald-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.chats.hint}
            </p>
          </div>

          {filteredConversations.length === 0 ? (
            <div className="glass-panel flex flex-col items-center justify-center px-6 py-14 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-500/12 text-teal-600 dark:text-teal-300">
                <MessageSquareWarning className="h-5 w-5" />
              </div>
              <h2 className="mt-4 font-display text-base font-semibold text-slate-900 dark:text-white">
                {t.chats.emptyTitle}
              </h2>
              <p className="mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
                {!isConfigured ? t.chats.emptyUnconfigured : t.chats.emptyReady}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
              <div className="glass-panel overflow-hidden xl:col-span-4">
                <ul className="divide-y divide-slate-200/60 dark:divide-white/10">
                  {filteredConversations.map((conv) => {
                    const isSelected = selected?.id === conv.id;
                    return (
                      <li key={conv.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedId(conv.id)}
                          className={`block w-full px-5 py-4 text-start transition-colors ${
                            isSelected
                              ? 'bg-teal-500/12 dark:bg-teal-400/12'
                              : 'hover:bg-white/45 dark:hover:bg-white/5'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span
                              className={`status-pill ${
                                conv.status === 'closed_by_admin'
                                  ? 'border-red-400/30 bg-red-500/12 text-red-700 dark:text-red-300'
                                  : conv.status === 'paused'
                                    ? 'border-amber-400/30 bg-amber-500/12 text-amber-700 dark:text-amber-300'
                                    : 'border-emerald-400/30 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                              }`}
                            >
                              {CONVERSATION_STATUS_LABELS_I18N[locale][conv.status]}
                            </span>
                            <span className="tabular-nums text-slate-400">
                              {formatRelativeTimeLocalized(
                                conv.last_message_at,
                                locale
                              )}
                            </span>
                          </div>
                          <p className="mt-2 truncate text-sm font-semibold text-slate-900 dark:text-white">
                            {conv.property?.title ?? '—'}
                          </p>
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            {conv.buyer?.full_name ?? '—'} ↔{' '}
                            {conv.counterparty?.full_name ?? '—'} (
                            {conv.counterparty_type === 'broker'
                              ? t.chats.broker
                              : t.chats.owner}
                            )
                          </p>
                          {(conv.has_violation || conv.admin_joined) && (
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              {conv.has_violation && (
                                <span className="status-pill border-red-400/30 bg-red-500/12 text-red-700 dark:text-red-300">
                                  <AlertTriangle className="h-3 w-3" />
                                  {t.chats.violationBadge}
                                </span>
                              )}
                              {conv.admin_joined && (
                                <span className="status-pill border-teal-400/30 bg-teal-500/12 text-teal-700 dark:text-teal-300">
                                  <ShieldCheck className="h-3 w-3" />
                                  {t.chats.adminJoinedBadge}
                                </span>
                              )}
                            </div>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>

              {selected && (
                <div className="glass-panel flex flex-col overflow-hidden xl:col-span-8">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/60 px-5 py-4 dark:border-white/10">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {selected.property?.title ?? '—'}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {selected.buyer?.full_name ?? '—'} ·{' '}
                        {selected.counterparty?.full_name ?? '—'} (
                        {selected.counterparty_type === 'broker'
                          ? t.chats.broker
                          : t.chats.owner}
                        )
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={!isAdmin || togglingJoin}
                        onClick={() => void handleToggleAdminJoin()}
                        className="glass-btn-secondary py-1.5 text-xs whitespace-nowrap"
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

                      {selected.status === 'active' ? (
                        <button
                          type="button"
                          disabled={!isAdmin || updatingStatus}
                          onClick={() => void handleStatusChange('paused')}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/12 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-500/20 disabled:opacity-50 dark:text-amber-200 whitespace-nowrap"
                        >
                          <PauseCircle className="h-3.5 w-3.5" />
                          <span>{t.chats.pause}</span>
                        </button>
                      ) : selected.status === 'paused' ? (
                        <button
                          type="button"
                          disabled={!isAdmin || updatingStatus}
                          onClick={() => void handleStatusChange('active')}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/12 px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-500/20 disabled:opacity-50 dark:text-emerald-200 whitespace-nowrap"
                        >
                          <PlayCircle className="h-3.5 w-3.5" />
                          <span>{t.chats.resume}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={!isAdmin || updatingStatus}
                          onClick={() => void handleStatusChange('active')}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-500/25 disabled:opacity-50 dark:text-emerald-200 whitespace-nowrap"
                        >
                          <LockOpen className="h-3.5 w-3.5" />
                          <span>{t.chats.reopen}</span>
                        </button>
                      )}

                      {selected.status !== 'closed_by_admin' && (
                        <button
                          type="button"
                          disabled={!isAdmin || updatingStatus}
                          onClick={() =>
                            void handleStatusChange('closed_by_admin')
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl border border-red-400/35 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-500/20 disabled:opacity-50 dark:text-red-300 whitespace-nowrap"
                        >
                          <Lock className="h-3.5 w-3.5" />
                          <span>{t.chats.closeFinal}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="max-h-[420px] min-h-[260px] flex-1 space-y-3 overflow-y-auto p-5">
                    {loadingMessages ? (
                      <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                        {t.common.loading}
                      </p>
                    ) : messages.length === 0 ? (
                      <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                        {t.chats.noMessages}
                      </p>
                    ) : (
                      messages.map((msg) => {
                        const isAdminMsg = msg.sender_role === 'admin';
                        return (
                          <div
                            key={msg.id}
                            className={`max-w-[85%] rounded-2xl border px-4 py-3 text-sm backdrop-blur-md ${
                              msg.is_flagged || msg.is_blocked
                                ? 'me-auto border-red-400/35 bg-red-500/12 text-red-950 dark:text-red-100'
                                : isAdminMsg
                                  ? 'me-auto border-teal-400/35 bg-teal-500/15 text-teal-950 dark:text-teal-100'
                                  : 'ms-auto border-white/60 bg-white/75 text-slate-900 dark:border-white/10 dark:bg-slate-800/75 dark:text-slate-100'
                            }`}
                          >
                            <div className="mb-1 flex items-center justify-between gap-4 text-[11px] text-slate-500 dark:text-slate-400">
                              <span className="font-semibold">
                                {isAdminMsg
                                  ? t.chats.adminLabel
                                  : msg.sender?.full_name ?? msg.sender_role}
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
                              <p className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-red-700 dark:text-red-300">
                                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                <span>{msg.flag_reason}</span>
                              </p>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  <form
                    onSubmit={handleSendAdminReply}
                    className="flex items-center gap-2 border-t border-slate-200/60 p-4 dark:border-white/10"
                  >
                    <input
                      type="text"
                      value={composer}
                      disabled={!isAdmin || sending}
                      onChange={(e) => setComposer(e.target.value)}
                      placeholder={t.chats.adminReplyPlaceholder}
                      className="glass-input flex-1"
                    />
                    <button
                      type="submit"
                      disabled={!isAdmin || sending || !composer.trim()}
                      className="glass-btn-primary px-4 py-2.5 text-xs whitespace-nowrap"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>{t.chats.send}</span>
                    </button>
                  </form>
                </div>
              )}
            </div>
          )}

          {/* Anti-Leak Tester */}
          <div className="glass-panel p-6">
            <div className="space-y-1">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {t.chats.testerTitle}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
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
