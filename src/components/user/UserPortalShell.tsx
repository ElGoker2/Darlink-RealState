import { useState } from 'react';
import {
  Building2,
  MessageSquare,
  Search,
  User as UserIcon,
  UserCheck,
} from 'lucide-react';
import type {
  ConversationRecord,
  Profile,
  PropertyRecord,
} from '../../types/database';
import { usePreferences } from '../../contexts/AppPreferencesContext';
import { getDict } from '../../lib/i18n';
import { RoleSelectionView } from './RoleSelectionView';
import { SellerPortalView } from './SellerPortalView';
import { BuyerPortalView } from './BuyerPortalView';
import { UserChatView } from './UserChatView';
import { ProfileView } from './ProfileView';
import { SupportTicketModal } from './SupportTicketModal';

export type UserPortalTab = 'role' | 'buyer' | 'seller' | 'chats' | 'profile';

interface UserPortalShellProps {
  activeTab: UserPortalTab;
  onSelectTab: (tab: UserPortalTab) => void;
  profile: Profile | null;
  isConfigured: boolean;
  activeConversation: ConversationRecord | null;
  unreadChatsCount: number;
  unreadCountsByConv: Record<string, number>;
  onActiveConversationChange: (conversationId: string | null) => void;
  onMarkConversationRead: (conversationId: string, upToIso?: string) => void;
  onConversationsLoaded: (conversations: ConversationRecord[]) => void;
  onSelectAccountRole: (role: 'seller' | 'buyer') => Promise<void>;
  onStartConversation: (conversation: ConversationRecord) => void;
  onProfileUpdated: (patch: Partial<Profile>) => void;
  onRequireAuth: () => void;
  onSignOut: () => void;
  onError: (msg: string) => void;
  onSuccess: (msg: string) => void;
}

export function UserPortalShell({
  activeTab,
  onSelectTab,
  profile,
  isConfigured,
  activeConversation,
  unreadChatsCount,
  unreadCountsByConv,
  onActiveConversationChange,
  onMarkConversationRead,
  onConversationsLoaded,
  onSelectAccountRole,
  onStartConversation,
  onProfileUpdated,
  onRequireAuth,
  onSignOut,
  onError,
  onSuccess,
}: UserPortalShellProps) {
  const { locale } = usePreferences();
  const t = getDict(locale);

  const [supportModalOpen, setSupportModalOpen] = useState(false);
  const [supportTargetProperty, setSupportTargetProperty] =
    useState<PropertyRecord | null>(null);

  const openSupportModal = (property: PropertyRecord | null = null) => {
    setSupportTargetProperty(property);
    setSupportModalOpen(true);
  };

  const tabs: Array<{ id: UserPortalTab; label: string; icon: typeof Search }> = [];

  if (!profile) {
    tabs.push({ id: 'role', label: t.userPortal.tabRole, icon: UserCheck });
  }

  tabs.push({ id: 'buyer', label: t.userPortal.tabBuyer, icon: Search });

  if (!profile || profile.role !== 'buyer') {
    tabs.push({ id: 'seller', label: t.userPortal.tabSeller, icon: Building2 });
  }

  tabs.push({ id: 'chats', label: t.userPortal.tabChats, icon: MessageSquare });

  if (profile) {
    tabs.push({ id: 'profile', label: t.userPortal.tabProfile, icon: UserIcon });
  }

  return (
    <div className="space-y-6">
      {/* Glass sub-navigation tabs */}
      <div className="glass-subtle inline-flex w-full flex-wrap items-center gap-1 p-1.5 shadow-[0_6px_20px_rgba(15,45,92,0.06)] backdrop-blur-md sm:w-auto">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          const hasUnreadChats = tab.id === 'chats' && unreadChatsCount > 0;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-all sm:flex-none whitespace-nowrap ${
                isActive
                  ? 'nav-pill-active'
                  : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
              }`}
            >
              <span className="relative inline-flex items-center">
                <Icon className="h-3.5 w-3.5" />
                {hasUnreadChats && (
                  <span
                    className="absolute -end-1 -top-1 h-2 w-2 rounded-full bg-red-500 ring-2 ring-white dark:ring-slate-900"
                    aria-hidden="true"
                  />
                )}
              </span>
              <span>{tab.label}</span>
              {hasUnreadChats && (
                <span
                  aria-label={`${unreadChatsCount}`}
                  className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-red-500 px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none tabular-nums text-white shadow-sm"
                >
                  {unreadChatsCount > 99 ? '99+' : unreadChatsCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {activeTab === 'role' && !profile && (
        <RoleSelectionView
          currentRole={null}
          onSelectRole={onSelectAccountRole}
        />
      )}

      {activeTab === 'buyer' && (
        <BuyerPortalView
          profile={profile}
          isConfigured={isConfigured}
          onRequireAuth={onRequireAuth}
          onStartConversationSuccess={onStartConversation}
          onOpenChats={() => onSelectTab('chats')}
          onSuccess={onSuccess}
          onError={onError}
        />
      )}

      {activeTab === 'seller' && (
        <SellerPortalView
          profile={profile}
          isConfigured={isConfigured}
          onProfileUpdated={onProfileUpdated}
          onSwitchToSellerRole={() => onSelectAccountRole('seller')}
          onStartConversationSuccess={onStartConversation}
          onOpenSupportTicket={(prop) => openSupportModal(prop)}
          onRequireAuth={onRequireAuth}
          onError={onError}
          onSuccess={onSuccess}
        />
      )}

      {activeTab === 'chats' && (
        <UserChatView
          profile={profile}
          isConfigured={isConfigured}
          initialConversation={activeConversation}
          unreadCountsByConv={unreadCountsByConv}
          onActiveConversationChange={onActiveConversationChange}
          onMarkConversationRead={onMarkConversationRead}
          onConversationsLoaded={onConversationsLoaded}
          onOpenSupport={() => openSupportModal(null)}
          onError={onError}
        />
      )}

      {activeTab === 'profile' && (
        <ProfileView
          profile={profile}
          isConfigured={isConfigured}
          unreadChatsCount={unreadChatsCount}
          onNavigateTab={onSelectTab}
          onOpenSupport={() => openSupportModal(null)}
          onProfileUpdated={onProfileUpdated}
          onRequireAuth={onRequireAuth}
          onSignOut={onSignOut}
          onError={onError}
          onSuccess={onSuccess}
        />
      )}

      <SupportTicketModal
        open={supportModalOpen}
        property={supportTargetProperty}
        profile={profile}
        isConfigured={isConfigured}
        onClose={() => {
          setSupportModalOpen(false);
          setSupportTargetProperty(null);
        }}
        onRequireAuth={onRequireAuth}
        onError={onError}
      />
    </div>
  );
}
