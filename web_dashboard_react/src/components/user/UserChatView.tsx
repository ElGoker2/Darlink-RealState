import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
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

interface UserChatViewProps {
  profile: Profile | null;
  isConfigured: boolean;
  initialConversation?: ConversationRecord | null;
  unreadCountsByConv?: Record<string, number>;
  onActiveConversationChange?: (conversationId: string | null) => void;
  onMarkConversationRead?: (conversationId: string, upToIso?: string) => void;
  onConversationsLoaded?: (conversations: ConversationRecord[]) => void;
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

    return () => {
      cancelled = true;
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

    const msgChannel = subscribeConversationMessages(selected.id, (msg) => {
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        return [...prev, msg];
      });
      onMarkConversationRead?.(selected.id, msg.created_at);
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

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!selected || !profile || !composer.trim()) return;
    if (profile.is_banned) {
      onError(t.common.bannedBanner);
      return;
    }
    if (selected.status !== 'active') {
      onError(
        selected.status === 'paused'
          ? t.userChat.pausedBanner
          : t.userChat.closedBanner
      );
      return;
    }

    setSending(true);
    try {
      const senderRole: 'buyer' | 'owner' | 'broker' | 'admin' =
        selected.buyer_id === profile.id
          ? 'buyer'
          : selected.counterparty_id === profile.id
            ? selected.counterparty_type
            : profile.role === 'admin'
              ? 'admin'
              : selected.counterparty_type;

      const result = await sendUserChatMessage({
        conversationId: selected.id,
        senderId: profile.id,
        senderRole,
        body: composer,
        locale,
      });

      if (result.blocked) {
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
      <div className="glass-panel flex items-center justify-center px-6 py-16 text-sm text-slate-500 dark:text-slate-400">
        {t.common.loading}
      </div>
    );
  }

  if (conversations.length === 0) {
    return (
      <div className="glass-panel flex flex-col items-center justify-center px-6 py-16 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-500/12 text-teal-600 dark:text-teal-300">
          <MessageSquare className="h-5 w-5" />
        </div>
        <h3 className="mt-4 font-display text-base font-semibold text-slate-900 dark:text-white">
          {t.userChat.title}
        </h3>
        <p className="mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
          {!isConfigured || !profile
            ? t.userChat.emptyListUnconfigured
            : t.userChat.emptyList}
        </p>
      </div>
    );
  }

  const isReadOnly =
    Boolean(profile?.is_banned) || selected?.status !== 'active';

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      {/* Threads */}
      <div className="glass-panel overflow-hidden xl:col-span-4">
        <ul className="divide-y divide-slate-200/60 dark:divide-white/10">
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
                  className={`block w-full px-5 py-4 text-start transition-colors ${
                    isSelected
                      ? 'bg-teal-500/12 dark:bg-teal-400/12'
                      : 'hover:bg-white/40 dark:hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="status-pill border-slate-300/60 bg-white/50 text-slate-700 dark:border-white/12 dark:bg-slate-800/50 dark:text-slate-200">
                        {CONVERSATION_STATUS_LABELS_I18N[locale][conv.status]}
                      </span>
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
                    <span className="tabular-nums text-slate-400">
                      {formatRelativeTimeLocalized(conv.last_message_at, locale)}
                    </span>
                  </div>
                  <p
                    className={`mt-2 truncate text-sm text-slate-900 dark:text-white ${
                      unreadCount > 0 ? 'font-bold' : 'font-semibold'
                    }`}
                  >
                    {conv.property?.title ?? '—'}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {conv.counterparty_type === 'broker'
                      ? t.chats.broker
                      : t.chats.owner}
                  </p>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Chat stream */}
      {selected && (
        <div className="glass-panel flex flex-col overflow-hidden xl:col-span-8">
          <div className="space-y-2 border-b border-slate-200/60 px-5 py-4 dark:border-white/10">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {selected.property?.title ?? '—'}
            </h3>
            <div className="flex items-center gap-2 rounded-xl border border-teal-400/30 bg-teal-500/10 px-3 py-2 text-xs text-teal-900 dark:text-teal-200">
              <ShieldCheck className="h-4 w-4 shrink-0 text-teal-600 dark:text-teal-400" />
              <span>
                {selected.admin_joined
                  ? t.userChat.adminJoinedBanner
                  : t.userChat.warningBanner}
              </span>
            </div>
            {selected.status !== 'active' && (
              <div className="flex items-center gap-2 rounded-xl border border-red-400/35 bg-red-500/12 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300">
                <Lock className="h-4 w-4 shrink-0" />
                <span>
                  {selected.status === 'paused'
                    ? t.userChat.pausedBanner
                    : t.userChat.closedBanner}
                </span>
              </div>
            )}
          </div>

          <div className="max-h-[420px] min-h-[260px] flex-1 space-y-3 overflow-y-auto p-5">
            {messages.map((msg) => {
              const isMine = msg.sender_id === profile?.id;
              const isAdminMsg = msg.sender_role === 'admin';
              return (
                <div
                  key={msg.id}
                  className={`max-w-[82%] rounded-2xl border px-4 py-3 text-sm backdrop-blur-md ${
                    msg.is_flagged
                      ? 'me-auto border-red-400/35 bg-red-500/12 text-red-900 dark:text-red-200'
                      : isAdminMsg
                        ? 'me-auto border-teal-400/35 bg-teal-500/15 text-teal-950 dark:text-teal-100'
                        : isMine
                          ? 'ms-auto border-transparent bg-gradient-to-l from-teal-600 to-emerald-600 text-white'
                          : 'me-auto border-white/60 bg-white/75 text-slate-900 dark:border-white/10 dark:bg-slate-800/75 dark:text-slate-100'
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between gap-4 text-[11px] opacity-80">
                    <span className="font-semibold">
                      {isAdminMsg
                        ? t.chats.adminLabel
                        : isMine
                          ? t.userChat.you
                          : msg.sender?.full_name ?? msg.sender_role}
                    </span>
                    <span className="tabular-nums">
                      {formatRelativeTimeLocalized(msg.created_at, locale)}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap">{msg.body}</p>
                </div>
              );
            })}
          </div>

          {liveCheck?.isFlagged && (
            <div className="border-t border-red-400/30 bg-red-500/12 px-4 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
              <span className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{liveCheck.reasons.join(' ')}</span>
              </span>
            </div>
          )}

          <form
            onSubmit={handleSend}
            className="flex items-center gap-2 border-t border-slate-200/60 p-4 dark:border-white/10"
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
              className="glass-input flex-1"
            />
            <button
              type="submit"
              disabled={isReadOnly || sending || !composer.trim()}
              className="glass-btn-primary px-4 py-2.5 whitespace-nowrap"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{t.chats.send}</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
