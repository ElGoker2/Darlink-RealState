import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Building2,
  Headphones,
  LifeBuoy,
  Lock,
  MessageSquare,
  Send,
  ShieldCheck,
} from 'lucide-react';
import type {
  ChatMessage,
  ConversationRecord,
  Profile,
} from '../../types/database';
import { usePreferences } from '../../contexts/AppPreferencesContext';
import { CONVERSATION_STATUS_LABELS_I18N, getDict } from '../../lib/i18n';
import { formatRelativeTimeLocalized } from '../../lib/formatters';
import { formatAppError, isNoRowsError } from '../../lib/normalizers';
import { inspectMessageAntiLeak } from '../../lib/antiLeak';
import {
  fetchMessages,
  subscribeConversationMessages,
  subscribeConversationUpdates,
} from '../../services/dashboardService';
import {
  fetchMyConversations,
  sendUserChatMessage,
} from '../../services/userPortalService';
import { supabase } from '../../lib/supabase';

const ACTIVE_ACTIVITY_WINDOW_MS = 15 * 60 * 1000;

function isThreadRecentlyActive(conv: ConversationRecord): boolean {
  if (conv.status !== 'active') return false;
  if (conv.admin_joined) return true;
  const lastTs = Date.parse(conv.last_message_at);
  if (Number.isNaN(lastTs)) return false;
  return Date.now() - lastTs <= ACTIVE_ACTIVITY_WINDOW_MS;
}

interface UserChatViewProps {
  profile: Profile | null;
  isConfigured: boolean;
  initialConversation?: ConversationRecord | null;
  unreadCountsByConv?: Record<string, number>;
  onActiveConversationChange?: (conversationId: string | null) => void;
  onMarkConversationRead?: (conversationId: string, upToIso?: string) => void;
  onConversationsLoaded?: (conversations: ConversationRecord[]) => void;
  onOpenSupport?: () => void;
  onError: (msg: string) => void;
}

export function UserChatView({
  profile,
  isConfigured,
  initialConversation,
  unreadCountsByConv,
  onActiveConversationChange,
  onMarkConversationRead,
  onConversationsLoaded,
  onOpenSupport,
  onError,
}: UserChatViewProps) {
  const { locale } = usePreferences();
  const t = getDict(locale);

  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [loadingConversations, setLoadingConversations] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(
    initialConversation?.id ?? null
  );
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [composer, setComposer] = useState('');
  const [sending, setSending] = useState(false);
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);

  const liveCheck = useMemo(
    () => (composer.trim() ? inspectMessageAntiLeak(composer, locale) : null),
    [composer, locale]
  );

  useEffect(() => {
    if (!initialConversation?.id) return;
    setSelectedId(initialConversation.id);
    setConversations((prev) => {
      if (prev.some((c) => c.id === initialConversation.id)) return prev;
      return [initialConversation, ...prev];
    });
  }, [initialConversation]);

  useEffect(() => {
    if (!profile?.id || !isConfigured) {
      setConversations([]);
      setMessages([]);
      setSelectedId(null);
      setComposer('');
      setSending(false);
      setLoadingConversations(false);
      return;
    }

    let cancelled = false;
    setLoadingConversations(true);
    fetchMyConversations(profile.id)
      .then((rows) => {
        if (cancelled) return;
        onConversationsLoaded?.(rows);
        setConversations((prev) => {
          const merged = [...rows];
          for (const existing of prev) {
            if (
              initialConversation?.id &&
              existing.id === initialConversation.id &&
              !merged.some((r) => r.id === existing.id)
            ) {
              merged.unshift(existing);
            }
          }
          return merged;
        });
        setSelectedId((curr) => curr ?? rows[0]?.id ?? null);
      })
      .catch((err) => {
        if (cancelled) return;
        if (isNoRowsError(err)) {
          setConversations([]);
          return;
        }
        console.error('[chats] failed to load conversations:', err);
        onError(formatAppError(err, t.userChat.loadError));
      })
      .finally(() => {
        if (!cancelled) setLoadingConversations(false);
      });

    const client = supabase;
    let refreshTimer: number | null = null;
    const listChannel = client
      ? client
          .channel(`user-conversations-list-${profile.id}`)
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'conversations' },
            () => {
              if (refreshTimer !== null) {
                window.clearTimeout(refreshTimer);
              }
              refreshTimer = window.setTimeout(() => {
                refreshTimer = null;
                fetchMyConversations(profile.id)
                  .then((rows) => {
                    if (cancelled) return;
                    onConversationsLoaded?.(rows);
                    setConversations(rows);
                  })
                  .catch((err) => {
                    console.warn('[chats] conversations realtime refresh warning:', err);
                  });
              }, 250);
            }
          )
          .subscribe()
      : null;

    return () => {
      cancelled = true;
      if (refreshTimer !== null) {
        window.clearTimeout(refreshTimer);
      }
      if (client && listChannel) {
        void client.removeChannel(listChannel);
      }
    };
  }, [
    profile?.id,
    isConfigured,
    onError,
    onConversationsLoaded,
    t.userChat.loadError,
  ]);

  const selected = useMemo(
    () =>
      conversations.find((c) => c.id === selectedId) ??
      conversations[0] ??
      null,
    [conversations, selectedId]
  );

  useEffect(() => {
    const activeId = selected?.id ?? null;
    onActiveConversationChange?.(activeId);
    return () => {
      onActiveConversationChange?.(null);
    };
  }, [selected?.id, onActiveConversationChange]);

  useEffect(() => {
    if (!selected?.id || !isConfigured || !profile?.id) {
      setMessages([]);
      return;
    }

    let cancelled = false;
    onMarkConversationRead?.(selected.id);
    fetchMessages(selected.id)
      .then((rows) => {
        if (cancelled) return;
        setMessages(rows);
        const latestIso = rows[rows.length - 1]?.created_at;
        onMarkConversationRead?.(selected.id, latestIso);
      })
      .catch((err) => {
        if (cancelled) return;
        if (isNoRowsError(err)) {
          setMessages([]);
          return;
        }
        console.error('[chats] failed to load messages:', err);
        onError(formatAppError(err, t.userChat.loadError));
      });

    const msgChannel = subscribeConversationMessages(selected.id, {
      onMessageInsert: (msg) => {
        setMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev, msg];
        });
        onMarkConversationRead?.(selected.id, msg.created_at);
      },
      onMessageUpdate: (updated) => {
        setMessages((prev) =>
          prev.map((m) => (m.id === updated.id ? { ...m, ...updated } : m))
        );
      },
    });

    const convChannel = subscribeConversationUpdates(selected.id, (updated) => {
      setConversations((prev) =>
        prev.map((c) =>
          c.id === updated.id
            ? {
                ...c,
                status: updated.status,
                admin_joined: updated.admin_joined,
                joined_admin_id: updated.joined_admin_id,
                has_violation: updated.has_violation,
                last_message_at: updated.last_message_at,
              }
            : c
        )
      );
    });

    return () => {
      cancelled = true;
      void msgChannel?.unsubscribe();
      void convChannel?.unsubscribe();
    };
  }, [
    selected?.id,
    isConfigured,
    profile?.id,
    onError,
    onMarkConversationRead,
    t.userChat.loadError,
  ]);

  useEffect(() => {
    const el = messagesContainerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [selected?.id, messages.length]);

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!selected || !profile || !composer.trim()) return;
    if (profile.is_banned) {
      onError(t.common.bannedBanner);
      return;
    }
    if (selected.status !== 'active') {
      onError(t.userChat.closedBanner);
      return;
    }

    setSending(true);
    try {
      const senderRole: 'buyer' | 'owner' | 'broker' | 'admin' =
        selected.property?.owner_id && selected.property.owner_id === profile.id
          ? 'owner'
          : selected.buyer_id === profile.id
            ? 'buyer'
            : selected.counterparty_id === profile.id
              ? selected.counterparty_type
              : profile.role === 'admin'
                ? 'admin'
                : 'buyer';

      const result = await sendUserChatMessage({
        conversationId: selected.id,
        senderId: profile.id,
        senderRole,
        body: composer,
        locale,
      });

      if (result.blocked) {
        if (result.message) {
          const blockedMsg = result.message;
          setMessages((prev) => {
            if (prev.some((m) => m.id === blockedMsg.id)) return prev;
            return [
              ...prev,
              {
                ...blockedMsg,
                sender: {
                  id: profile.id,
                  full_name: profile.full_name,
                  role: profile.role,
                },
              },
            ];
          });
          setComposer('');
        }
        onError(`${t.userChat.flaggedBlockedPrefix} ${result.reasons[0]}`);
        return;
      }

      setMessages((prev) => {
        if (prev.some((m) => m.id === result.message.id)) return prev;
        return [
          ...prev,
          {
            ...result.message,
            sender: {
              id: profile.id,
              full_name: profile.full_name,
              role: profile.role,
            },
          },
        ];
      });
      setComposer('');
    } catch (err) {
      console.error('[chats] failed to send message:', err);
      onError(formatAppError(err, t.userChat.sendError));
    } finally {
      setSending(false);
    }
  };

  if (loadingConversations) {
    return (
      <section className="sky-panel-surface flex items-center justify-center px-6 py-20 text-sm font-medium text-[#0F2D5C] dark:text-[#EBF2FA]">
        {t.common.loading}
      </section>
    );
  }

  if (conversations.length === 0) {
    return (
      <section className="sky-panel-surface flex flex-col items-center justify-center px-6 py-20 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#DCE7F5] bg-[#EBF2FA] text-[#1D56A3] dark:border-[#DCE7F5]/35 dark:bg-[#EBF2FA]/15 dark:text-[#93C5FD]">
          <MessageSquare className="h-6 w-6" />
        </div>
        <h3 className="mt-4 font-display text-lg font-bold text-[#0F2D5C] dark:text-white">
          {t.userChat.title}
        </h3>
        <p className="mt-2 max-w-md text-sm leading-relaxed text-[#3A5780] dark:text-[#EBF2FA]/85">
          {!isConfigured || !profile
            ? t.userChat.emptyListUnconfigured
            : t.userChat.emptyList}
        </p>
        {onOpenSupport && profile && isConfigured && (
          <button
            type="button"
            onClick={onOpenSupport}
            className="sky-panel-btn-secondary mt-6 px-5 py-2.5 text-xs"
          >
            <LifeBuoy className="h-4 w-4 text-[#1D56A3] dark:text-[#93C5FD]" />
            <span>{t.profile.contactSupportBtn}</span>
          </button>
        )}
      </section>
    );
  }

  const isReadOnly =
    Boolean(profile?.is_banned) || selected?.status !== 'active';

  return (
    <section className="sky-panel-surface p-5 sm:p-7 lg:p-8">
      {/* Header strip */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-[#DCE7F5] pb-5 dark:border-[#DCE7F5]/20">
        <div className="flex items-center gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#DCE7F5] bg-[#EBF2FA] text-[#1D56A3] dark:border-[#DCE7F5]/35 dark:bg-[#EBF2FA]/15 dark:text-[#93C5FD]">
            <Headphones className="h-5 w-5" />
          </span>
          <div className="space-y-0.5">
            <h2 className="font-display text-base font-bold text-[#0F2D5C] dark:text-white sm:text-lg">
              {t.userChat.title}
            </h2>
            <p className="text-xs leading-relaxed text-[#3A5780] dark:text-[#EBF2FA]/82">
              {t.userChat.mediatorSubtitle}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {onOpenSupport && profile && (
            <button
              type="button"
              onClick={onOpenSupport}
              className="sky-panel-btn-secondary px-3.5 py-2 text-xs whitespace-nowrap"
            >
              <LifeBuoy className="h-3.5 w-3.5 text-[#1D56A3] dark:text-[#93C5FD]" />
              <span>{t.profile.contactSupportBtn}</span>
            </button>
          )}
          <span className="sky-panel-badge">
            <ShieldCheck className="h-3.5 w-3.5 text-[#1D56A3] dark:text-[#93C5FD]" />
            <span>{t.userChat.mediatorTitle}</span>
            <span className="font-mono tabular-nums opacity-80">
              · {conversations.length}
            </span>
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:h-[clamp(520px,calc(100vh-300px),680px)] xl:grid-cols-12 xl:items-stretch">
        {/* Threads List (bounded internal scroll) */}
        <div className="sky-panel-subcard flex max-h-[300px] min-h-0 flex-col overflow-hidden xl:col-span-4 xl:h-full xl:max-h-none">
          <div className="sky-panel-header flex shrink-0 items-center justify-between gap-2 border-b px-4 py-3 text-xs">
            <span className="font-semibold text-[#0F2D5C] dark:text-white">
              {t.userChat.mediatorTitle}
            </span>
            <span className="rounded-full border border-[#DCE7F5] bg-white px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-[#0F2D5C] dark:border-[#DCE7F5]/25 dark:bg-[#EBF2FA]/12 dark:text-[#EBF2FA]">
              {conversations.length}
            </span>
          </div>
          <ul className="min-h-0 flex-1 divide-y divide-[#DCE7F5] overflow-y-auto dark:divide-[#DCE7F5]/18">
            {conversations.map((conv) => {
              const unreadCount = unreadCountsByConv?.[conv.id] ?? 0;
              const isSelected = selected?.id === conv.id;
              return (
                <li key={conv.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId(conv.id);
                      onMarkConversationRead?.(conv.id, conv.last_message_at);
                    }}
                    className={`block w-full px-4 py-4 text-start transition-all ${
                      isSelected
                        ? 'bg-[#EBF2FA] shadow-[inset_3px_0_0_0_#0F2D5C] dark:bg-[#EBF2FA]/22 dark:shadow-[inset_3px_0_0_0_#FFFFFF]'
                        : 'hover:bg-[#EBF2FA]/55 dark:hover:bg-[#EBF2FA]/12'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(() => {
                          const isLive = isThreadRecentlyActive(conv);
                          return (
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${
                                conv.status === 'closed_by_admin'
                                  ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-300/45 dark:bg-red-500/25 dark:text-red-100'
                                  : isLive
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-300/45 dark:bg-emerald-500/22 dark:text-emerald-100'
                                    : 'border-[#DCE7F5] bg-white text-[#0F2D5C] dark:border-[#DCE7F5]/30 dark:bg-[#EBF2FA]/12 dark:text-[#EBF2FA]/85'
                              }`}
                            >
                              {conv.status === 'active' && (
                                <span
                                  className={`h-1.5 w-1.5 rounded-full ${
                                    isLive
                                      ? 'bg-emerald-500 dark:bg-emerald-300'
                                      : 'bg-[#1D56A3] dark:bg-[#93C5FD]/70'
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
                        {unreadCount > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-red-500 px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none tabular-nums text-white shadow-sm">
                            <span
                              className="h-1.5 w-1.5 rounded-full bg-white"
                              aria-hidden="true"
                            />
                            {unreadCount > 99 ? '99+' : unreadCount}
                          </span>
                        )}
                      </div>
                      <span className="tabular-nums text-[#3A5780] dark:text-[#EBF2FA]/70">
                        {formatRelativeTimeLocalized(conv.last_message_at, locale)}
                      </span>
                    </div>

                    <p
                      className={`mt-2.5 truncate text-sm text-[#0F2D5C] dark:text-white ${
                        unreadCount > 0 ? 'font-bold' : 'font-semibold'
                      }`}
                    >
                      {conv.property?.title ?? '—'}
                    </p>

                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-[#3A5780] dark:text-[#EBF2FA]/80">
                      <span className="inline-flex items-center gap-1 font-medium text-[#1D56A3] dark:text-[#BFDBFE]">
                        <Headphones className="h-3 w-3 shrink-0" />
                        <span>{t.userChat.mediatorTitle}</span>
                      </span>
                      {conv.property?.city && (
                        <span className="inline-flex items-center gap-1 opacity-85">
                          <Building2 className="h-3 w-3 shrink-0" />
                          <span>{conv.property.city}</span>
                        </span>
                      )}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Active Chat Stream (bounded height, internal scroll, pinned bottom composer) */}
        {selected && (
          <div className="sky-panel-subcard flex h-[520px] min-h-0 flex-col overflow-hidden bg-white xl:col-span-8 xl:h-full dark:bg-[#152E52]/85">
            <div className="sky-panel-header shrink-0 space-y-3.5 border-b px-6 py-4">
              <div className="flex flex-wrap items-start justify-between gap-3.5">
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="sky-panel-badge py-1 text-[11px]">
                      <Headphones className="h-3.5 w-3.5 text-[#1D56A3] dark:text-[#93C5FD]" />
                      <span>{t.userChat.mediatorTitle}</span>
                    </span>
                    {selected.property?.city && (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DCE7F5] bg-white px-3 py-1 text-[11px] font-medium text-[#0F2D5C] dark:border-[#DCE7F5]/25 dark:bg-[#EBF2FA]/10 dark:text-[#EBF2FA]">
                        <Building2 className="h-3 w-3 text-[#1D56A3] dark:text-[#93C5FD]" />
                        <span>
                          {selected.property.city}
                          {selected.property.district
                            ? ` · ${selected.property.district}`
                            : ''}
                        </span>
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm font-bold leading-snug text-[#0F2D5C] dark:text-white sm:text-base">
                    {selected.property?.title ?? '—'}
                  </h3>
                </div>

                <span
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold whitespace-nowrap ${
                    selected.status === 'closed_by_admin'
                      ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-300/45 dark:bg-red-500/25 dark:text-red-100'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-300/45 dark:bg-emerald-500/22 dark:text-emerald-100'
                  }`}
                >
                  {CONVERSATION_STATUS_LABELS_I18N[locale][selected.status]}
                </span>
              </div>

              <div className="flex items-start gap-2.5 rounded-xl border border-[#DCE7F5] bg-white px-4 py-2.5 text-xs leading-relaxed text-[#3A5780] dark:border-[#DCE7F5]/25 dark:bg-[#EBF2FA]/10 dark:text-[#EBF2FA]">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#1D56A3] dark:text-[#93C5FD]" />
                <span>
                  {selected.admin_joined
                    ? t.userChat.adminJoinedBanner
                    : t.userChat.warningBanner}
                </span>
              </div>

              {selected.status !== 'active' && (
                <div className="flex items-center gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700 dark:border-red-300/45 dark:bg-red-500/22 dark:text-red-100">
                  <Lock className="h-4 w-4 shrink-0" />
                  <span>{t.userChat.closedBanner}</span>
                </div>
              )}
            </div>

            <div
              ref={messagesContainerRef}
              className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-white p-5 sm:p-6 dark:bg-transparent"
            >
              {messages.length === 0 ? (
                <div className="flex h-full min-h-[200px] flex-col items-center justify-center text-center text-xs text-[#3A5780] dark:text-[#EBF2FA]/75">
                  <MessageSquare className="mb-2 h-6 w-6 text-[#1D56A3] dark:text-[#93C5FD]/80" />
                  <p className="max-w-sm leading-relaxed">
                    {t.userChat.noMessagesYet}
                  </p>
                </div>
              ) : (
                messages.map((msg) => {
                  const isMine = msg.sender_id === profile?.id;
                  const isAdminMsg = msg.sender_role === 'admin';
                  const isBlocked = Boolean(msg.is_blocked || msg.is_flagged);
                  return (
                    <div
                      key={msg.id}
                      className={`max-w-[82%] rounded-2xl border px-4 py-3 text-sm ${
                        isBlocked
                          ? 'me-auto border-red-200 bg-red-50 text-red-800 dark:border-red-300/45 dark:bg-red-500/25 dark:text-red-50'
                          : isAdminMsg
                            ? 'me-auto border-[#DCE7F5] bg-[#EBF2FA] text-[#0F2D5C] dark:border-[#93C5FD]/45 dark:bg-[#1D56A3]/45 dark:text-white'
                            : isMine
                              ? 'ms-auto border-[#0F2D5C] bg-gradient-to-br from-[#0F2D5C] to-[#1D56A3] text-white shadow-[0_6px_18px_rgba(15,45,92,0.2)] dark:border-[#DCE7F5]/90 dark:from-white dark:to-[#EBF2FA] dark:text-[#0A192F] dark:shadow-md'
                              : 'me-auto border-[#DCE7F5] bg-[#F4F8FD] text-[#0F2D5C] dark:border-[#DCE7F5]/30 dark:bg-[#EBF2FA]/14 dark:text-white'
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-between gap-4 text-[11px] opacity-85">
                        <span className="font-semibold">
                          {isMine
                            ? t.userChat.you
                            : t.chats.adminLabel}
                        </span>
                        <span className="tabular-nums">
                          {formatRelativeTimeLocalized(msg.created_at, locale)}
                        </span>
                      </div>
                      {isBlocked ? (
                        <div className="space-y-1">
                          <p className="flex items-center gap-1.5 text-xs font-semibold leading-relaxed">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                            <span>{t.userChat.blockedMessagePlaceholder}</span>
                          </p>
                          {msg.flag_reason && (
                            <p className="text-[11px] opacity-85">
                              {msg.flag_reason}
                            </p>
                          )}
                        </div>
                      ) : (
                        <p className="whitespace-pre-wrap leading-relaxed">
                          {msg.body}
                        </p>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {liveCheck?.isFlagged && (
              <div className="shrink-0 border-t border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700 dark:border-red-300/35 dark:bg-red-500/25 dark:text-red-50">
                <span className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{liveCheck.reasons.join(' ')}</span>
                </span>
              </div>
            )}

            <form
              onSubmit={handleSend}
              className="sky-panel-header mt-auto flex shrink-0 items-center gap-3 border-t p-4 sm:p-5"
            >
              <input
                type="text"
                disabled={isReadOnly || sending}
                value={composer}
                onChange={(e) => setComposer(e.target.value)}
                placeholder={
                  isReadOnly
                    ? t.userChat.composerDisabled
                    : t.userChat.composerPlaceholder
                }
                className="sky-panel-input flex-1"
              />
              <button
                type="submit"
                disabled={isReadOnly || sending || !composer.trim()}
                className="sky-panel-btn-primary px-6 py-3 whitespace-nowrap"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{t.chats.send}</span>
              </button>
            </form>
          </div>
        )}
      </div>
    </section>
  );
}
