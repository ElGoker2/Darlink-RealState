import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  AlertCircle,
  Ban,
  Check,
  CheckCircle2,
  Copy,
  Database,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import { FIX_GRANTS_SQL } from './data/projectArtifacts';
import {
  AppPreferencesProvider,
  usePreferences,
} from './contexts/AppPreferencesContext';
import { getDict } from './lib/i18n';
import {
  ACCOUNT_DELETED_EVENT,
  formatAppError,
  isDeletedAccountError,
} from './lib/normalizers';
import { clearAllLocalSessionArtifacts } from './lib/roleFallback';
import type {
  ConversationRecord,
  DashboardSection,
  NotificationRecord,
  Profile,
  PropertyRecord,
  SupportTicketRecord,
  SupportTicketStatus,
  UserRole,
} from './types/database';
import {
  DatabaseGrantsError,
  StaleAuthSessionError,
  deleteProperty,
  fetchConversations,
  fetchNotifications,
  fetchOrBootstrapProfile,
  fetchProfiles,
  fetchProperties,
  fetchSupportTickets,
  markAllNotificationsRead,
  markEntityNotificationsRead,
  markNotificationRead,
  resolveConversationViolation,
  reviewProperty,
  setUserBanStatus,
  setUserVerifiedStatus,
  signOutAdmin,
  subscribeAdminDashboardRealtime,
  subscribeSelfProfileRealtime,
  togglePropertyImageFlag,
  updateSupportTicket,
  updateUserRole,
  verifySessionAccountActive,
} from './services/dashboardService';
import {
  fetchMyConversations,
  fetchUnreadMessageCounts,
  loadChatLastSeenMap,
  saveChatLastSeenMap,
  subscribeUserChatRealtime,
  updateMyAccountRole,
} from './services/userPortalService';
import { Sidebar } from './components/Sidebar';
import { TopBar, type AppPortalMode } from './components/TopBar';
import { AuthGateModal } from './components/AuthGateModal';
import { SetPasswordView } from './components/SetPasswordView';
import { NotificationsView } from './components/NotificationsView';
import { PropertyQueueView } from './components/PropertyQueueView';
import { UsersManagementView } from './components/UsersManagementView';
import { LiveChatMonitorView } from './components/LiveChatMonitorView';
import { ProjectSetupView } from './components/ProjectSetupView';
import {
  UserPortalShell,
  type UserPortalTab,
} from './components/user/UserPortalShell';

const isSetPasswordPathname = (pathname: string): boolean =>
  /^\/set-password\/?$/i.test(pathname);

function ArkanAppShell() {
  const { locale, isRtl } = usePreferences();
  const t = getDict(locale);

  const [currentPath, setCurrentPath] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );
  const isSetPasswordRoute = isSetPasswordPathname(currentPath);
  const isSetPasswordRouteRef = useRef(isSetPasswordRoute);
  isSetPasswordRouteRef.current = isSetPasswordRoute;

  const navigateToPath = useCallback((path: string, replace = false) => {
    if (typeof window !== 'undefined') {
      const method = replace ? 'replaceState' : 'pushState';
      window.history[method]({}, document.title, path);
      setCurrentPath(new URL(path, window.location.origin).pathname);
    } else {
      setCurrentPath(path);
    }
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      setCurrentPath(window.location.pathname);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const [portalMode, setPortalMode] = useState<AppPortalMode>('user');
  const [activeSection, setActiveSection] =
    useState<DashboardSection>('properties');
  const [userPortalTab, setUserPortalTab] = useState<UserPortalTab>('buyer');
  const [activeUserConversation, setActiveUserConversation] =
    useState<ConversationRecord | null>(null);
  const [unreadCountsByConv, setUnreadCountsByConv] = useState<
    Record<string, number>
  >({});

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [authUser, setAuthUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const routedUserIdRef = useRef<string | null>(null);
  const hadLoadedProfileRef = useRef(false);
  const manualSignOutRef = useRef(false);
  const deletedAccountHandlingRef = useRef(false);
  const lastIntegrityCheckRef = useRef(0);
  const userConvIdsRef = useRef<Set<string>>(new Set());
  const lastSeenMapRef = useRef<Record<string, string>>({});
  const seenMsgIdsRef = useRef<Set<string>>(new Set());
  const activeChatConvIdRef = useRef<string | null>(null);
  const portalModeRef = useRef<AppPortalMode>('user');
  const userPortalTabRef = useRef<UserPortalTab>('buyer');

  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [properties, setProperties] = useState<PropertyRecord[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [supportTickets, setSupportTickets] = useState<SupportTicketRecord[]>([]);
  const [focusedPropertyId, setFocusedPropertyId] = useState<string | null>(null);
  const [focusedConversationId, setFocusedConversationId] = useState<string | null>(null);
  const [focusedUserId, setFocusedUserId] = useState<string | null>(null);
  const [queryErrors, setQueryErrors] = useState<string[]>([]);
  const [dbGrantsMissing, setDbGrantsMissing] = useState(false);
  const [retryingProfile, setRetryingProfile] = useState(false);
  const [sqlCopied, setSqlCopied] = useState(false);

  const [feedback, setFeedback] = useState<{
    type: 'error' | 'success';
    text: string;
  } | null>(null);

  const showError = useCallback((text: string) => {
    setFeedback({ type: 'error', text });
  }, []);

  const showSuccess = useCallback((text: string) => {
    setFeedback({ type: 'success', text });
    window.setTimeout(() => {
      setFeedback((curr) => (curr?.text === text ? null : curr));
    }, 3500);
  }, []);

  const isAdmin = Boolean(profile && profile.role === 'admin' && !profile.is_banned);

  useEffect(() => {
    portalModeRef.current = portalMode;
  }, [portalMode]);

  useEffect(() => {
    userPortalTabRef.current = userPortalTab;
  }, [userPortalTab]);

  // Safety guard: never allow non-admins or guests to stay in admin mode
  useEffect(() => {
    if (!isAdmin && portalMode === 'admin') {
      setPortalMode('user');
    }
  }, [isAdmin, portalMode]);

  const routeByProfile = useCallback((p: Profile) => {
    if (p.role === 'admin' && !p.is_banned) {
      setPortalMode('admin');
      setActiveSection('properties');
    } else if (p.role === 'seller' || p.role === 'broker') {
      setPortalMode('user');
      setUserPortalTab('seller');
    } else {
      setPortalMode('user');
      setUserPortalTab('buyer');
    }
  }, []);

  const refreshUserUnreadCounts = useCallback(async (userId: string) => {
    try {
      const userConvs = await fetchMyConversations(userId);
      const ids = userConvs.map((c) => c.id).filter(Boolean);
      userConvIdsRef.current = new Set(ids);
      const counts = await fetchUnreadMessageCounts(
        userId,
        ids,
        lastSeenMapRef.current
      );
      if (
        portalModeRef.current === 'user' &&
        userPortalTabRef.current === 'chats' &&
        activeChatConvIdRef.current
      ) {
        delete counts[activeChatConvIdRef.current];
      }
      setUnreadCountsByConv(counts);
    } catch (err) {
      console.warn('[chats] refreshUserUnreadCounts warning:', err);
    }
  }, []);

  const handleMarkConversationRead = useCallback(
    (conversationId: string, upToIso?: string) => {
      if (!profile?.id || !conversationId) return;
      const nowMs = Date.now();
      const upToMs = upToIso ? Date.parse(upToIso) : NaN;
      const targetMs = Number.isNaN(upToMs) ? nowMs : Math.max(nowMs, upToMs);
      const existingRaw = lastSeenMapRef.current[conversationId];
      const existingMs = existingRaw ? Date.parse(existingRaw) : 0;
      const finalMs = Math.max(
        Number.isNaN(existingMs) ? 0 : existingMs,
        targetMs
      );
      const nextMap = {
        ...lastSeenMapRef.current,
        [conversationId]: new Date(finalMs).toISOString(),
      };
      lastSeenMapRef.current = nextMap;
      saveChatLastSeenMap(profile.id, nextMap);
      setUnreadCountsByConv((prev) => {
        if (!prev[conversationId]) return prev;
        const next = { ...prev };
        delete next[conversationId];
        return next;
      });
    },
    [profile?.id]
  );

  const handleActiveConversationChange = useCallback(
    (conversationId: string | null) => {
      activeChatConvIdRef.current = conversationId;
    },
    []
  );

  const handleUserConversationsLoaded = useCallback(
    (rows: ConversationRecord[]) => {
      for (const c of rows) {
        if (c.id) userConvIdsRef.current.add(c.id);
      }
    },
    []
  );

  const loadAllData = useCallback(async () => {
    if (!isSupabaseConfigured || !isAdmin) return;
    setIsRefreshing(true);
    const errors: string[] = [];

    try {
      const results = await Promise.allSettled([
        fetchNotifications(),
        fetchProperties('all'),
        fetchProfiles(),
        fetchConversations(),
        fetchSupportTickets(),
      ]);

      const [notifRes, propRes, profileRes, convRes, ticketRes] = results;

      if (notifRes.status === 'fulfilled') {
        setNotifications(notifRes.value);
      } else {
        const msg = formatAppError(notifRes.reason, 'Failed to load notifications');
        console.error('[admin] notifications query failed:', notifRes.reason);
        errors.push(`Notifications: ${msg}`);
      }

      if (propRes.status === 'fulfilled') {
        setProperties(propRes.value);
      } else {
        const msg = formatAppError(propRes.reason, 'Failed to load properties');
        console.error('[admin] properties query failed:', propRes.reason);
        errors.push(`Properties: ${msg}`);
      }

      if (profileRes.status === 'fulfilled') {
        setProfiles(profileRes.value);
      } else {
        const msg = formatAppError(profileRes.reason, 'Failed to load profiles');
        console.error('[admin] profiles query failed:', profileRes.reason);
        errors.push(`Profiles: ${msg}`);
      }

      if (convRes.status === 'fulfilled') {
        setConversations(convRes.value);
      } else {
        const msg = formatAppError(convRes.reason, 'Failed to load conversations');
        console.error('[admin] conversations query failed:', convRes.reason);
        errors.push(`Conversations: ${msg}`);
      }

      if (ticketRes.status === 'fulfilled') {
        setSupportTickets(ticketRes.value);
      } else {
        const msg = formatAppError(ticketRes.reason, 'Failed to load support tickets');
        console.error('[admin] support_tickets query failed:', ticketRes.reason);
        errors.push(`Support tickets: ${msg}`);
      }

      setQueryErrors(errors);
    } finally {
      setIsRefreshing(false);
    }
  }, [isAdmin]);

  const resetAllAppState = useCallback(() => {
    setNotifications([]);
    setProperties([]);
    setProfiles([]);
    setConversations([]);
    setSupportTickets([]);
    setFocusedPropertyId(null);
    setFocusedConversationId(null);
    setFocusedUserId(null);
    setQueryErrors([]);
    setDbGrantsMissing(false);
    setUnreadCountsByConv({});
    setActiveUserConversation(null);
    userConvIdsRef.current = new Set();
    lastSeenMapRef.current = {};
    seenMsgIdsRef.current = new Set();
    activeChatConvIdRef.current = null;
    hadLoadedProfileRef.current = false;
    setProfile(null);
    setAuthUser(null);
    routedUserIdRef.current = null;
    setPortalMode('user');
    setActiveSection('properties');
    setUserPortalTab('buyer');
  }, []);

  const handleDeletedAccountSignOut = useCallback(
    async (userIdHint?: string) => {
      if (deletedAccountHandlingRef.current) return;
      deletedAccountHandlingRef.current = true;
      try {
        await supabase?.auth.signOut({ scope: 'local' }).catch(() => undefined);
        clearAllLocalSessionArtifacts(userIdHint);
        resetAllAppState();
        showError(t.auth.accountDeletedNotice);
        setAuthModalOpen(true);
      } finally {
        window.setTimeout(() => {
          deletedAccountHandlingRef.current = false;
        }, 500);
      }
    },
    [resetAllAppState, showError, t.auth.accountDeletedNotice]
  );

  useEffect(() => {
    if (!supabase) return;

    const urlHash = window.location.hash || '';
    const urlParams = new URLSearchParams(window.location.search);
    const isRecoveryUrl =
      urlHash.includes('type=recovery') ||
      urlHash.includes('type=invite') ||
      urlParams.get('type') === 'recovery' ||
      urlParams.get('type') === 'invite';

    if (isRecoveryUrl && !isSetPasswordPathname(window.location.pathname)) {
      isSetPasswordRouteRef.current = true;
      window.history.replaceState(
        {},
        document.title,
        `/set-password${window.location.search}${window.location.hash}`
      );
      setCurrentPath('/set-password');
    }

    let hadSession = false;

    supabase.auth.getSession().then(({ data }) => {
      const nextUser = data.session?.user ?? null;
      hadSession = Boolean(nextUser);
      setAuthUser(nextUser);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (event, session) => {
        const nextUser = session?.user ?? null;
        if (event === 'PASSWORD_RECOVERY') {
          isSetPasswordRouteRef.current = true;
          if (!isSetPasswordPathname(window.location.pathname)) {
            window.history.replaceState(
              {},
              document.title,
              `/set-password${window.location.search}${window.location.hash}`
            );
            setCurrentPath('/set-password');
          }
          setAuthUser(nextUser);
          hadSession = Boolean(nextUser);
          return;
        }
        if (
          !nextUser &&
          (hadSession || hadLoadedProfileRef.current) &&
          !manualSignOutRef.current &&
          !isSetPasswordRouteRef.current
        ) {
          if (!deletedAccountHandlingRef.current) {
            if (event === 'SIGNED_OUT') {
              void handleDeletedAccountSignOut();
            } else {
              clearAllLocalSessionArtifacts();
              resetAllAppState();
            }
          }
        } else {
          setAuthUser(nextUser);
        }
        hadSession = Boolean(nextUser);
      }
    );

    return () => {
      listener.subscription.unsubscribe();
    };
  }, [handleDeletedAccountSignOut, resetAllAppState]);

  const loadProfileForUser = useCallback(
    async (user: User) => {
      setRetryingProfile(true);
      try {
        const p = await fetchOrBootstrapProfile(user);
        setDbGrantsMissing(false);
        hadLoadedProfileRef.current = true;
        setProfile(p);
        if (routedUserIdRef.current !== p.id && !isSetPasswordRouteRef.current) {
          routedUserIdRef.current = p.id;
          routeByProfile(p);
        }
      } catch (err) {
        if (
          err instanceof StaleAuthSessionError ||
          isDeletedAccountError(err)
        ) {
          console.warn(
            '[auth] Cleared stale/deleted account session and redirected to sign-in.'
          );
          await handleDeletedAccountSignOut(user.id);
        } else if (err instanceof DatabaseGrantsError) {
          setProfile(null);
          setDbGrantsMissing(true);
          console.warn(
            '[auth] Database table grants pending (42501). Run supabase/004_fix_grants.sql in Supabase SQL Editor.'
          );
        } else {
          console.error('[auth] profile load/bootstrap failed:', err);
          showError(formatAppError(err, 'Failed to load profile.'));
        }
      } finally {
        setRetryingProfile(false);
      }
    },
    [handleDeletedAccountSignOut, routeByProfile, showError]
  );

  useEffect(() => {
    if (!authUser || !isSupabaseConfigured) {
      hadLoadedProfileRef.current = false;
      setProfile(null);
      setDbGrantsMissing(false);
      routedUserIdRef.current = null;
      return;
    }

    void loadProfileForUser(authUser);
  }, [authUser, loadProfileForUser]);

  // Monitor active user/profile existence in real time + focus/periodic integrity checks
  useEffect(() => {
    const activeUid = authUser?.id;
    if (!activeUid || !isSupabaseConfigured) return;

    const handleDeletedEvent = () => {
      void handleDeletedAccountSignOut(activeUid);
    };

    window.addEventListener(ACCOUNT_DELETED_EVENT, handleDeletedEvent);

    const selfProfileChannel = subscribeSelfProfileRealtime(activeUid, {
      onProfileUpdated: (patch) => {
        setProfile((curr) =>
          curr && curr.id === activeUid ? { ...curr, ...patch } : curr
        );
      },
      onProfileDeleted: () => {
        console.warn('[auth] Signed-in user profile deleted in Supabase.');
        void handleDeletedAccountSignOut(activeUid);
      },
    });

    const runIntegrityCheck = async (force = false) => {
      if (!hadLoadedProfileRef.current) return;
      const now = Date.now();
      if (!force && now - lastIntegrityCheckRef.current < 12000) return;
      lastIntegrityCheckRef.current = now;

      const status = await verifySessionAccountActive(activeUid);
      if (status === 'deleted') {
        console.warn('[auth] Signed-in account no longer exists on server.');
        await handleDeletedAccountSignOut(activeUid);
      }
    };

    const handleFocusOrVisibility = () => {
      if (document.visibilityState === 'hidden') return;
      void runIntegrityCheck(false);
    };

    window.addEventListener('focus', handleFocusOrVisibility);
    document.addEventListener('visibilitychange', handleFocusOrVisibility);
    const intervalId = window.setInterval(() => {
      void runIntegrityCheck(true);
    }, 45000);

    return () => {
      window.removeEventListener(ACCOUNT_DELETED_EVENT, handleDeletedEvent);
      window.removeEventListener('focus', handleFocusOrVisibility);
      document.removeEventListener('visibilitychange', handleFocusOrVisibility);
      window.clearInterval(intervalId);
      void selfProfileChannel?.unsubscribe();
    };
  }, [authUser?.id, handleDeletedAccountSignOut]);

  useEffect(() => {
    const activeUid = authUser?.id;
    if (!activeUid || !isSupabaseConfigured || !hadLoadedProfileRef.current) {
      return;
    }
    const now = Date.now();
    if (now - lastIntegrityCheckRef.current < 12000) return;
    lastIntegrityCheckRef.current = now;

    let cancelled = false;
    void verifySessionAccountActive(activeUid).then((status) => {
      if (!cancelled && status === 'deleted') {
        console.warn('[auth] Signed-in account no longer exists on navigation.');
        void handleDeletedAccountSignOut(activeUid);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [
    authUser?.id,
    portalMode,
    userPortalTab,
    activeSection,
    handleDeletedAccountSignOut,
  ]);

  const handleCopyGrantsSql = async () => {
    try {
      await navigator.clipboard.writeText(FIX_GRANTS_SQL);
      setSqlCopied(true);
      window.setTimeout(() => setSqlCopied(false), 2000);
    } catch {
      showError(
        locale === 'ar'
          ? 'تعذّر النسخ التلقائي. يمكنك نسخ الكود من ملف supabase/004_fix_grants.sql.'
          : 'Could not copy automatically. Copy directly from supabase/004_fix_grants.sql.'
      );
    }
  };

  useEffect(() => {
    if (!profile?.id || !isSupabaseConfigured) {
      userConvIdsRef.current = new Set();
      lastSeenMapRef.current = {};
      seenMsgIdsRef.current = new Set();
      activeChatConvIdRef.current = null;
      setUnreadCountsByConv({});
      return;
    }

    lastSeenMapRef.current = loadChatLastSeenMap(profile.id);
    void refreshUserUnreadCounts(profile.id);

    const userInboxChannel = subscribeUserChatRealtime(profile.id, {
      onMessageInsert: (msg) => {
        if (!msg.id || !msg.conversation_id) return;
        if (seenMsgIdsRef.current.has(msg.id)) return;
        seenMsgIdsRef.current.add(msg.id);
        if (seenMsgIdsRef.current.size > 200) {
          const oldest = seenMsgIdsRef.current.values().next().value;
          if (oldest) seenMsgIdsRef.current.delete(oldest);
        }

        if (msg.sender_id === profile.id || msg.is_blocked) return;

        if (!userConvIdsRef.current.has(msg.conversation_id)) {
          void refreshUserUnreadCounts(profile.id);
          return;
        }

        const isCurrentlyViewing =
          portalModeRef.current === 'user' &&
          userPortalTabRef.current === 'chats' &&
          activeChatConvIdRef.current === msg.conversation_id;

        if (isCurrentlyViewing) {
          handleMarkConversationRead(msg.conversation_id, msg.created_at);
        } else {
          setUnreadCountsByConv((prev) => ({
            ...prev,
            [msg.conversation_id]: (prev[msg.conversation_id] ?? 0) + 1,
          }));
        }
      },
      onConversationChange: () => {
        void refreshUserUnreadCounts(profile.id);
      },
    });

    return () => {
      void userInboxChannel?.unsubscribe();
    };
  }, [
    profile?.id,
    isSupabaseConfigured,
    refreshUserUnreadCounts,
    handleMarkConversationRead,
  ]);

  useEffect(() => {
    if (!isAdmin) return;
    void loadAllData();

    const channel = subscribeAdminDashboardRealtime({
      onNotificationInsert: (record) => {
        setNotifications((prev) => {
          if (prev.some((n) => n.id === record.id)) return prev;
          return [record, ...prev];
        });
      },
      onNotificationsChange: () => {
        fetchNotifications()
          .then(setNotifications)
          .catch((err) => console.error('[realtime] notifications refresh failed:', err));
      },
      onPropertyChange: () => {
        fetchProperties('all')
          .then(setProperties)
          .catch((err) => console.error('[realtime] properties refresh failed:', err));
        fetchNotifications()
          .then(setNotifications)
          .catch((err) => console.error('[realtime] notifications refresh failed:', err));
      },
      onConversationChange: () => {
        fetchConversations()
          .then(setConversations)
          .catch((err) => console.error('[realtime] conversations refresh failed:', err));
        fetchNotifications()
          .then(setNotifications)
          .catch((err) => console.error('[realtime] notifications refresh failed:', err));
      },
      onProfileChange: () => {
        fetchProfiles()
          .then(setProfiles)
          .catch((err) => console.error('[realtime] profiles refresh failed:', err));
        fetchProperties('all')
          .then(setProperties)
          .catch((err) => console.error('[realtime] properties refresh after profile change failed:', err));
        fetchConversations()
          .then(setConversations)
          .catch((err) => console.error('[realtime] conversations refresh after profile change failed:', err));
        fetchSupportTickets()
          .then(setSupportTickets)
          .catch((err) => console.error('[realtime] tickets refresh after profile change failed:', err));
        fetchNotifications()
          .then(setNotifications)
          .catch((err) => console.error('[realtime] notifications refresh after profile change failed:', err));
      },
      onSupportTicketChange: () => {
        fetchSupportTickets()
          .then(setSupportTickets)
          .catch((err) => console.error('[realtime] support_tickets refresh failed:', err));
      },
    });

    return () => {
      void channel?.unsubscribe();
    };
  }, [isAdmin, loadAllData]);

  const handleSignOut = async () => {
    const activeUid = profile?.id ?? authUser?.id;
    manualSignOutRef.current = true;
    try {
      await signOutAdmin().catch((err) => {
        if (!isDeletedAccountError(err)) {
          throw err;
        }
        return supabase?.auth.signOut({ scope: 'local' }).catch(() => undefined);
      });
      clearAllLocalSessionArtifacts(activeUid);
      resetAllAppState();
      showSuccess(t.common.signOut);
    } catch (err) {
      console.error('[auth] sign out failed:', err);
      showError(formatAppError(err, 'Sign out failed.'));
    } finally {
      window.setTimeout(() => {
        manualSignOutRef.current = false;
      }, 250);
    }
  };

  const handleProfileUpdated = useCallback((patch: Partial<Profile>) => {
    setProfile((curr) => (curr ? { ...curr, ...patch } : curr));
  }, []);

  const handleMarkNotificationRead = async (id: string) => {
    try {
      await markNotificationRead(id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
      );
    } catch (err) {
      console.error('[admin] markNotificationRead failed:', err);
      showError(formatAppError(err, 'Failed to update alert.'));
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    } catch (err) {
      console.error('[admin] markAllNotificationsRead failed:', err);
      showError(formatAppError(err, 'Failed to update alerts.'));
    }
  };

  const handleReviewProperty = async (params: {
    propertyId: string;
    adminId: string;
    decision: 'approved' | 'rejected';
    rejectionReason?: string;
    imagesCheckedNoPhone: boolean;
  }) => {
    try {
      await reviewProperty(params);
      await markEntityNotificationsRead('property', params.propertyId);
      setNotifications((prev) =>
        prev.map((n) =>
          n.entity_type === 'property' &&
          (n.reference_id ?? n.entity_id) === params.propertyId
            ? { ...n, is_read: true }
            : n
        )
      );
      const updated = await fetchProperties('all');
      setProperties(updated);
      showSuccess(
        params.decision === 'approved'
          ? t.properties.approveBtn
          : t.properties.rejectBtn
      );
    } catch (err) {
      console.error('[admin] reviewProperty failed:', err);
      showError(formatAppError(err, 'Failed to save review.'));
    }
  };

  const handleDeleteProperty = async (propertyId: string) => {
    try {
      await deleteProperty(propertyId);
      setProperties((prev) => prev.filter((p) => p.id !== propertyId));
      setConversations((prev) =>
        prev.filter((c) => c.property_id !== propertyId)
      );
      setNotifications((prev) =>
        prev.filter(
          (n) =>
            !(
              n.entity_type === 'property' &&
              (n.reference_id ?? n.entity_id) === propertyId
            )
        )
      );
      setFocusedPropertyId((curr) => (curr === propertyId ? null : curr));
      showSuccess(t.properties.deletedSuccess);
    } catch (err) {
      console.error('[admin] deleteProperty failed:', err);
      showError(formatAppError(err, 'Failed to delete property.'));
      throw err;
    }
  };

  const handleToggleImageFlag = async (imageId: string, flagged: boolean) => {
    try {
      await togglePropertyImageFlag(imageId, flagged);
      const updated = await fetchProperties('all');
      setProperties(updated);
      showSuccess(
        flagged
          ? t.properties.flaggedImageBadge
          : t.properties.unflagImageAction
      );
    } catch (err) {
      console.error('[admin] togglePropertyImageFlag failed:', err);
      showError(formatAppError(err, 'Failed to update image flag.'));
    }
  };

  const handleChangeRole = async (targetUserId: string, role: UserRole) => {
    try {
      await updateUserRole(targetUserId, role);
      setProfiles((prev) =>
        prev.map((p) => (p.id === targetUserId ? { ...p, role } : p))
      );
      showSuccess(t.users.roleUpdated);
    } catch (err) {
      console.error('[admin] updateUserRole failed:', err);
      showError(formatAppError(err, 'Failed to update role.'));
    }
  };

  const handleToggleVerify = async (userId: string, isVerified: boolean) => {
    try {
      const result = await setUserVerifiedStatus(userId, isVerified);
      setProfiles((prev) =>
        prev.map((p) =>
          p.id === userId ? { ...p, is_verified: result.isVerified } : p
        )
      );
      setProfile((curr) =>
        curr && curr.id === userId
          ? { ...curr, is_verified: result.isVerified }
          : curr
      );
      showSuccess(
        result.isVerified ? t.users.verifySuccess : t.users.unverifySuccess
      );
    } catch (err) {
      console.error('[admin] setUserVerifiedStatus failed:', err);
      showError(formatAppError(err, 'Failed to update verification status.'));
    }
  };

  const handleBanToggle = async (params: {
    userId: string;
    isBanned: boolean;
    banReason?: string;
  }) => {
    try {
      await setUserBanStatus(params);
      setProfiles((prev) =>
        prev.map((p) =>
          p.id === params.userId
            ? {
                ...p,
                is_banned: params.isBanned,
                ban_reason: params.isBanned ? (params.banReason ?? null) : null,
              }
            : p
        )
      );
      showSuccess(params.isBanned ? t.users.banSuccess : t.users.unbanSuccess);
    } catch (err) {
      console.error('[admin] setUserBanStatus failed:', err);
      showError(formatAppError(err, 'Failed to update ban.'));
    }
  };

  const handleUpdateSupportTicket = async (params: {
    ticketId: string;
    status: SupportTicketStatus;
    adminNotes?: string;
  }) => {
    try {
      await updateSupportTicket(params);
      const rows = await fetchSupportTickets();
      setSupportTickets(rows);
    } catch (err) {
      console.error('[admin] updateSupportTicket failed:', err);
      throw err;
    }
  };

  const handleSelectAccountRole = async (role: 'seller' | 'buyer') => {
    if (
      profile &&
      isSupabaseConfigured &&
      profile.role !== 'admin' &&
      profile.role !== 'broker'
    ) {
      try {
        await updateMyAccountRole(profile.id, role);
        setProfile((curr) => (curr ? { ...curr, role } : curr));
      } catch (err) {
        console.error('[auth] updateMyAccountRole failed:', err);
        showError(formatAppError(err, 'Failed to save account role.'));
      }
    }
    setUserPortalTab(role === 'seller' ? 'seller' : 'buyer');
  };

  const enrichedProperties = useMemo(() => {
    if (profiles.length === 0) return properties;
    const profileMap = new Map(profiles.map((p) => [p.id, p]));
    return properties.map((prop) => {
      const matchedOwner = profileMap.get(prop.owner_id);
      if (!matchedOwner) return prop;
      return {
        ...prop,
        owner: {
          id: matchedOwner.id,
          full_name: matchedOwner.full_name || prop.owner?.full_name || '—',
          email: matchedOwner.email ?? prop.owner?.email,
          role: matchedOwner.role,
          avatar_url: matchedOwner.avatar_url,
          is_banned: matchedOwner.is_banned,
          is_verified: matchedOwner.is_verified,
        },
      };
    });
  }, [properties, profiles]);

  const handleOpenNotificationEntity = useCallback((item: NotificationRecord) => {
    const refId = item.reference_id ?? item.entity_id;
    if (!refId) return;
    if (item.entity_type === 'property') {
      setFocusedPropertyId(refId);
      setActiveSection('properties');
    } else if (item.entity_type === 'conversation') {
      setFocusedConversationId(refId);
      setActiveSection('chats');
    } else if (item.entity_type === 'profile') {
      setFocusedUserId(refId);
      setActiveSection('users');
    }
  }, []);

  const unreadViolationConversationIds = useMemo(() => {
    const ids = new Set<string>();
    for (const n of notifications) {
      if (!n.is_read && n.type === 'chat_violation') {
        const refId = n.reference_id ?? n.entity_id;
        if (refId) ids.add(refId);
      }
    }
    return Array.from(ids);
  }, [notifications]);

  const handleResolveConversationViolation = useCallback(async (convId: string) => {
    if (!convId) return;
    // Update badge counts immediately in UI state
    setConversations((prev) =>
      prev.map((c) => (c.id === convId ? { ...c, has_violation: false } : c))
    );
    setNotifications((prev) =>
      prev.map((n) =>
        n.entity_type === 'conversation' &&
        (n.reference_id ?? n.entity_id) === convId
          ? { ...n, is_read: true }
          : n
      )
    );

    try {
      await Promise.all([
        markEntityNotificationsRead('conversation', convId),
        resolveConversationViolation(convId),
      ]);
    } catch (err) {
      console.error('[admin] handleResolveConversationViolation failed:', err);
      const [rows, notifs] = await Promise.all([
        fetchConversations().catch(() => null),
        fetchNotifications().catch(() => null),
      ]);
      if (rows) setConversations(rows);
      if (notifs) setNotifications(notifs);
    }
  }, []);

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const pendingPropsCount = enrichedProperties.filter(
    (p) => p.status === 'pending_review'
  ).length;
  const openTicketsCount = supportTickets.filter(
    (tk) => tk.status === 'open' || tk.status === 'in_progress'
  ).length;
  const flaggedChatsAndTicketsCount =
    conversations.filter((c) => c.has_violation).length + openTicketsCount;
  const totalAdminAlertCount =
    unreadCount + pendingPropsCount + flaggedChatsAndTicketsCount;

  const totalUnreadUserChats = Object.values(unreadCountsByConv).reduce(
    (sum, n) => sum + n,
    0
  );

  const showAdminConsole = portalMode === 'admin' && isAdmin;

  const activeTitle = showAdminConsole
    ? t.sectionTitles[activeSection]
    : userPortalTab === 'role'
      ? t.sectionTitles.roleSelect
      : userPortalTab === 'seller'
        ? t.sectionTitles.sellerPortal
        : userPortalTab === 'buyer'
          ? t.sectionTitles.buyerPortal
          : userPortalTab === 'profile'
            ? t.sectionTitles.profile
            : t.sectionTitles.userChats;

  const showMobilePortalSwitcher = Boolean(profile && isAdmin);

  if (isSetPasswordRoute) {
    return (
      <SetPasswordView
        onComplete={(sessionUser) => {
          isSetPasswordRouteRef.current = false;
          routedUserIdRef.current = null;
          navigateToPath('/', true);
          showSuccess(
            locale === 'ar'
              ? 'تم تعيين كلمة المرور بنجاح.'
              : 'Password set successfully.'
          );
          if (sessionUser) {
            if (authUser?.id === sessionUser.id && profile) {
              routedUserIdRef.current = profile.id;
              routeByProfile(profile);
            }
            setAuthUser(sessionUser);
          }
        }}
        onGoHome={() => {
          isSetPasswordRouteRef.current = false;
          navigateToPath('/', true);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen">
      {showAdminConsole && (
        <Sidebar
          activeSection={activeSection}
          onSelectSection={setActiveSection}
          unreadNotifications={unreadCount}
          pendingProperties={pendingPropsCount}
          flaggedChats={flaggedChatsAndTicketsCount}
          profile={profile}
          isConfigured={isSupabaseConfigured}
          onOpenAuth={() => setAuthModalOpen(true)}
          onSignOut={() => void handleSignOut()}
          onSwitchToUserPortal={() => setPortalMode('user')}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />
      )}

      <div
        className={
          showAdminConsole
            ? isRtl
              ? 'lg:pr-64'
              : 'lg:pl-64'
            : ''
        }
      >
        <TopBar
          portalMode={showAdminConsole ? 'admin' : 'user'}
          onChangePortalMode={(next) => {
            if (next === 'admin' && !isAdmin) return;
            setPortalMode(next);
          }}
          title={activeTitle}
          profile={profile}
          isAdmin={isAdmin}
          isConfigured={isSupabaseConfigured}
          isAuthenticated={Boolean(profile)}
          isRefreshing={isRefreshing}
          adminAlertCount={totalAdminAlertCount}
          onRefresh={() => void loadAllData()}
          onOpenMobileMenu={
            showAdminConsole ? () => setMobileMenuOpen(true) : undefined
          }
          onOpenAuth={() => setAuthModalOpen(true)}
          onOpenProfile={() => {
            setPortalMode('user');
            setUserPortalTab('profile');
          }}
          onOpenSetup={() => {
            if (!isAdmin) return;
            setPortalMode('admin');
            setActiveSection('setup');
          }}
        />

        <main className="mx-auto w-full max-w-[1560px] space-y-7 px-5 py-7 sm:px-8 lg:px-12">
          {/* Mobile Portal Switcher (strictly signed-in admins only) */}
          {showMobilePortalSwitcher && (
            <div className="glass-subtle flex items-center gap-1 p-1 md:hidden">
              <button
                type="button"
                onClick={() => setPortalMode('user')}
                className={`flex-1 rounded-lg px-3 py-2 text-xs font-semibold transition-all ${
                  !showAdminConsole
                    ? 'nav-pill-active'
                    : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                }`}
              >
                {t.portalUser}
              </button>
              <button
                type="button"
                onClick={() => setPortalMode('admin')}
                className={`flex-1 rounded-lg px-3 py-2 text-xs font-semibold transition-all ${
                  showAdminConsole
                    ? 'nav-pill-active'
                    : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                }`}
              >
                {t.portalAdmin}
              </button>
            </div>
          )}

          {/* Banned account notice */}
          {profile?.is_banned && (
            <div className="flex items-center gap-3 rounded-2xl border border-red-400/40 bg-red-500/12 px-5 py-4 text-sm text-red-900 backdrop-blur-xl dark:text-red-200">
              <Ban className="h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
              <span>
                {t.common.bannedBanner}
                {profile.ban_reason ? ` (${profile.ban_reason})` : ''}
              </span>
            </div>
          )}

          {/* Setup banner when env vars are missing */}
          {!isSupabaseConfigured &&
            !(showAdminConsole && activeSection === 'setup') && (
              <div className="glass-panel flex flex-col gap-3 border-amber-400/35 bg-amber-500/10 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-0.5">
                  <p className="text-sm font-bold text-amber-900 dark:text-amber-200">
                    {t.common.connectBannerTitle}
                  </p>
                  <p className="text-xs text-amber-800/90 dark:text-amber-300/90">
                    {t.common.connectBannerDesc}
                  </p>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setPortalMode('admin');
                      setActiveSection('setup');
                    }}
                    className="self-start rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 sm:self-auto whitespace-nowrap"
                  >
                    {t.common.openSetup}
                  </button>
                )}
              </div>
            )}

          {/* Database grants setup notice when external Supabase returns 42501 */}
          {dbGrantsMissing && authUser && (
            <div
              role="alert"
              className="glass-panel border-amber-400/45 bg-amber-500/12 p-5 text-sm text-amber-950 dark:text-amber-100"
            >
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex items-start gap-3">
                  <Database className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
                  <div className="space-y-1">
                    <p className="font-bold">
                      {locale === 'ar'
                        ? 'مطلوب تفعيل صلاحيات قاعدة البيانات (خطأ 42501)'
                        : 'Database table permissions required (42501)'}
                    </p>
                    <p className="text-xs leading-relaxed opacity-90">
                      {locale === 'ar'
                        ? 'تم تسجيل دخولك بنجاح، لكن قاعدة البيانات تحتاج لتنفيذ صلاحيات القراءة والتحديث مرة واحدة داخل محرر SQL في Supabase.'
                        : 'You are signed in, but your database needs the table GRANT statements from supabase/004_fix_grants.sql run once in Supabase SQL Editor.'}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyGrantsSql()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700 whitespace-nowrap"
                  >
                    {sqlCopied ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        <span>{t.common.copied}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>
                          {locale === 'ar' ? 'نسخ كود SQL' : 'Copy SQL Fix'}
                        </span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={retryingProfile}
                    onClick={() => void loadProfileForUser(authUser)}
                    className="glass-btn-secondary py-2 text-xs whitespace-nowrap"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${
                        retryingProfile ? 'animate-spin' : ''
                      }`}
                    />
                    <span>
                      {locale === 'ar' ? 'إعادة المحاولة' : 'Retry'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="rounded-xl border border-amber-500/35 px-3 py-2 text-xs font-medium hover:bg-amber-500/15 whitespace-nowrap"
                  >
                    {t.common.signOut}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Prominent Admin Query Error Banner (never hide failures as 0/empty) */}
          {showAdminConsole && queryErrors.length > 0 && (
            <div
              role="alert"
              className="rounded-2xl border border-red-400/45 bg-red-500/12 px-5 py-4 text-sm text-red-900 backdrop-blur-xl dark:text-red-200"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                  <div className="space-y-1">
                    <p className="font-bold">{t.common.queryErrorTitle}</p>
                    <ul className="list-inside list-disc text-xs opacity-90">
                      {queryErrors.map((err) => (
                        <li key={err} dir="ltr" className="text-start">
                          {err}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setQueryErrors([])}
                  className="shrink-0 text-xs underline underline-offset-2"
                >
                  {t.common.close}
                </button>
              </div>
            </div>
          )}

          {/* Toast / Feedback */}
          {feedback && (
            <div
              role="status"
              className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm backdrop-blur-xl ${
                feedback.type === 'error'
                  ? 'border-red-400/40 bg-red-500/12 text-red-900 dark:text-red-200'
                  : 'border-emerald-400/40 bg-emerald-500/12 text-emerald-900 dark:text-emerald-200'
              }`}
            >
              <span className="flex items-center gap-2">
                {feedback.type === 'error' ? (
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                )}
                <span>{feedback.text}</span>
              </span>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className="text-xs underline underline-offset-2"
              >
                {t.common.close}
              </button>
            </div>
          )}

          {/* Protected Admin notice for signed-in non-admin users */}
          {portalMode === 'admin' &&
            profile &&
            !isAdmin &&
            activeSection !== 'setup' && (
              <div className="glass-panel flex flex-col gap-3 border-amber-400/35 bg-amber-500/10 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
                  <div>
                    <h2 className="text-sm font-bold text-[#0F2D5C] dark:text-white">
                      {t.common.adminOnlyTitle}
                    </h2>
                    <p className="mt-1 text-xs text-[#3A5780] dark:text-slate-300">
                      {t.common.adminOnlyDesc}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPortalMode('user')}
                  className="glass-btn-primary self-start sm:self-auto whitespace-nowrap"
                >
                  {t.common.switchToUserPortal}
                </button>
              </div>
            )}

          {!showAdminConsole ? (
            <UserPortalShell
              activeTab={userPortalTab}
              onSelectTab={setUserPortalTab}
              profile={profile}
              isConfigured={isSupabaseConfigured}
              activeConversation={activeUserConversation}
              unreadChatsCount={totalUnreadUserChats}
              unreadCountsByConv={unreadCountsByConv}
              onActiveConversationChange={handleActiveConversationChange}
              onMarkConversationRead={handleMarkConversationRead}
              onConversationsLoaded={handleUserConversationsLoaded}
              onSelectAccountRole={handleSelectAccountRole}
              onStartConversation={(conv) => {
                userConvIdsRef.current.add(conv.id);
                setActiveUserConversation(conv);
                setUserPortalTab('chats');
                handleMarkConversationRead(conv.id, conv.last_message_at);
              }}
              onProfileUpdated={handleProfileUpdated}
              onRequireAuth={() => setAuthModalOpen(true)}
              onSignOut={() => void handleSignOut()}
              onError={showError}
              onSuccess={showSuccess}
            />
          ) : (
            <>
              {activeSection === 'notifications' && (
                <NotificationsView
                  notifications={notifications}
                  isConfigured={isSupabaseConfigured}
                  isAdmin={isAdmin}
                  onMarkRead={handleMarkNotificationRead}
                  onMarkAllRead={handleMarkAllRead}
                  onOpenEntity={handleOpenNotificationEntity}
                  onNavigate={setActiveSection}
                />
              )}

              {activeSection === 'properties' && (
                <PropertyQueueView
                  properties={enrichedProperties}
                  isConfigured={isSupabaseConfigured}
                  isAdmin={isAdmin}
                  adminId={profile?.id ?? null}
                  focusedPropertyId={focusedPropertyId}
                  onClearFocus={() => setFocusedPropertyId(null)}
                  onReview={handleReviewProperty}
                  onDelete={handleDeleteProperty}
                  onToggleImageFlag={handleToggleImageFlag}
                  onNavigate={setActiveSection}
                />
              )}

              {activeSection === 'users' && (
                <UsersManagementView
                  profiles={profiles}
                  isConfigured={isSupabaseConfigured}
                  isAdmin={isAdmin}
                  currentAdminId={profile?.id ?? null}
                  focusedUserId={focusedUserId}
                  onClearFocus={() => setFocusedUserId(null)}
                  onChangeRole={handleChangeRole}
                  onToggleVerify={handleToggleVerify}
                  onBanToggle={handleBanToggle}
                  onNavigate={setActiveSection}
                />
              )}

              {activeSection === 'chats' && (
                <LiveChatMonitorView
                  conversations={conversations}
                  supportTickets={supportTickets}
                  profiles={profiles}
                  isConfigured={isSupabaseConfigured}
                  isAdmin={isAdmin}
                  adminId={profile?.id ?? null}
                  focusedConversationId={focusedConversationId}
                  unreadViolationConversationIds={unreadViolationConversationIds}
                  onClearFocus={() => setFocusedConversationId(null)}
                  onConversationsUpdated={async () => {
                    const [rows, notifs] = await Promise.all([
                      fetchConversations(),
                      fetchNotifications().catch(() => null),
                    ]);
                    setConversations(rows);
                    if (notifs) setNotifications(notifs);
                  }}
                  onMarkConversationNotificationsRead={
                    handleResolveConversationViolation
                  }
                  onUpdateSupportTicket={handleUpdateSupportTicket}
                  onError={showError}
                  onSuccess={showSuccess}
                />
              )}

              {activeSection === 'setup' && (
                <ProjectSetupView isConfigured={isSupabaseConfigured} />
              )}
            </>
          )}
        </main>
      </div>

      <AuthGateModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(mode, chosenRole) => {
          if (mode === 'signup') {
            setPortalMode('user');
            setUserPortalTab(chosenRole === 'seller' ? 'seller' : 'buyer');
            showSuccess(t.auth.signupSuccess);
          } else {
            showSuccess(t.auth.signinSuccess);
          }
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <AppPreferencesProvider>
      <ArkanAppShell />
    </AppPreferencesProvider>
  );
}
