import type { RealtimeChannel, User } from '@supabase/supabase-js';
import { ensureActiveSession, supabase } from '../lib/supabase';
import {
  getConversationRecipientId,
  isMissingColumnError,
  isNoRowsError,
  normalizeConversationRow,
  normalizeMessageRow,
  normalizePropertyRecord,
} from '../lib/normalizers';
import type {
  ChatMessage,
  ConversationRecord,
  ConversationStatus,
  NotificationRecord,
  Profile,
  PropertyRecord,
  PropertyStatus,
  SupportTicketRecord,
  SupportTicketStatus,
  UserPrivateDetails,
  UserRole,
} from '../types/database';

function requireClient() {
  if (!supabase) {
    throw new Error('لم يتم ضبط إعدادات الاتصال بقاعدة البيانات.');
  }
  return supabase;
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ---------- AUTH ----------
export async function signInAdmin(email: string, password: string) {
  const client = requireClient();
  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) throw error;
  return data;
}

export async function signOutAdmin() {
  const client = requireClient();
  const { error } = await client.auth.signOut();
  if (error) throw error;
}

export async function fetchCurrentProfile(userId: string): Promise<Profile | null> {
  const client = requireClient();
  const { data, error } = await client
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw error;
  return data as Profile | null;
}

export class DatabaseGrantsError extends Error {
  readonly code = '42501';
  constructor(message?: string) {
    super(
      message ??
        'Database permissions missing on public.profiles (42501). Run supabase/004_fix_grants.sql in your Supabase SQL Editor.'
    );
    this.name = 'DatabaseGrantsError';
  }
}

/**
 * Fetches the authenticated user's profile with up to 3 retry attempts (~400ms delay)
 * so database triggers immediately after signup never cause a false error.
 * If the row is still missing, upserts a safe fallback profile from auth metadata
 * (strictly constrained to 'buyer' or 'seller').
 */
export async function fetchOrBootstrapProfile(user: User): Promise<Profile> {
  const client = requireClient();

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const { data, error } = await client
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle();

    if (error) {
      if (error.code === '42501') {
        throw new DatabaseGrantsError();
      }
      console.error('[profiles] fetch error on attempt', attempt + 1, error);
      if (attempt === 2) throw error;
    } else if (data) {
      return data as Profile;
    }

    if (attempt < 2) {
      await delay(400);
    }
  }

  const meta = user.user_metadata ?? {};
  const rawRole = typeof meta.role === 'string' ? meta.role : 'buyer';
  const safeRole: UserRole = rawRole === 'seller' ? 'seller' : 'buyer';
  const fullName =
    typeof meta.full_name === 'string' && meta.full_name.trim()
      ? meta.full_name.trim()
      : (user.email?.split('@')[0] ?? 'مستخدم أركان');

  const { data: upserted, error: upsertError } = await client
    .from('profiles')
    .upsert(
      {
        id: user.id,
        full_name: fullName,
        role: safeRole,
      },
      { onConflict: 'id' }
    )
    .select('*')
    .single();

  if (upsertError) {
    if (upsertError.code === '42501') {
      throw new DatabaseGrantsError();
    }
    console.error('[profiles] fallback upsert error', upsertError);
    throw upsertError;
  }

  return upserted as Profile;
}

// ---------- NOTIFICATIONS ----------
export async function fetchNotifications(): Promise<NotificationRecord[]> {
  const client = requireClient();
  const { data, error } = await client
    .from('notifications')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data ?? []) as NotificationRecord[];
}

export async function markNotificationRead(id: string): Promise<void> {
  const client = requireClient();
  const { error } = await client
    .from('notifications')
    .update({ is_read: true })
    .eq('id', id);
  if (error) throw error;
}

export async function markAllNotificationsRead(): Promise<void> {
  const client = requireClient();
  const { error } = await client
    .from('notifications')
    .update({ is_read: true })
    .eq('is_read', false);
  if (error) throw error;
}

// ---------- PROPERTIES ----------
export async function fetchProperties(
  status?: PropertyStatus | 'all'
): Promise<PropertyRecord[]> {
  const client = requireClient();
  let query = client
    .from('properties')
    .select(
      `
      *,
      owner:profiles!properties_owner_id_fkey(id, full_name, role, is_banned),
      broker:profiles!properties_broker_id_fkey(id, full_name, role),
      property_images(*)
      `
    )
    .order('created_at', { ascending: false });

  if (status && status !== 'all') {
    query = query.eq('status', status);
  }

  const { data, error } = await query;
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map(normalizePropertyRecord);
}

export async function fetchOwnerPrivateDetails(
  userId: string
): Promise<UserPrivateDetails | null> {
  const client = requireClient();
  const { data, error } = await client
    .from('user_private_details')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return data as UserPrivateDetails | null;
}

export async function reviewProperty(params: {
  propertyId: string;
  adminId: string;
  decision: 'approved' | 'rejected';
  rejectionReason?: string;
  imagesCheckedNoPhone: boolean;
}): Promise<void> {
  const client = requireClient();
  await ensureActiveSession();

  const fullPayload: Record<string, unknown> = {
    status: params.decision,
    rejection_reason:
      params.decision === 'rejected'
        ? (params.rejectionReason?.trim() || null)
        : null,
    images_checked_no_phone: params.imagesCheckedNoPhone,
    reviewed_by: params.adminId,
    reviewed_at: new Date().toISOString(),
  };

  let res = await client
    .from('properties')
    .update(fullPayload)
    .eq('id', params.propertyId)
    .select('id')
    .maybeSingle();

  if (res.error && isMissingColumnError(res.error)) {
    console.warn(
      '[admin] reviewProperty optional column missing, retrying without review metadata:',
      res.error
    );
    const mediumPayload: Record<string, unknown> = {
      status: params.decision,
      rejection_reason:
        params.decision === 'rejected'
          ? (params.rejectionReason?.trim() || null)
          : null,
    };
    res = await client
      .from('properties')
      .update(mediumPayload)
      .eq('id', params.propertyId)
      .select('id')
      .maybeSingle();
  }

  if (res.error && isMissingColumnError(res.error)) {
    console.warn(
      '[admin] reviewProperty rejection_reason missing, retrying status only:',
      res.error
    );
    res = await client
      .from('properties')
      .update({ status: params.decision })
      .eq('id', params.propertyId)
      .select('id')
      .maybeSingle();
  }

  if (res.error) throw res.error;
  if (!res.data) {
    throw new Error(
      'لم يتم تحديث حالة العقار (تحقق من صلاحيات الأدمن / RLS على جدول properties).'
    );
  }
}

export async function deleteProperty(propertyId: string): Promise<void> {
  const client = requireClient();
  await ensureActiveSession();

  const { data, error } = await client
    .from('properties')
    .delete()
    .eq('id', propertyId)
    .select('id')
    .maybeSingle();

  if (error) throw error;
  if (!data) {
    throw new Error(
      'لم يتم حذف العقار (تحقق من صلاحيات الأدمن / سياسة DELETE على جدول properties).'
    );
  }
}

export async function togglePropertyImageFlag(
  imageId: string,
  flagged: boolean
): Promise<void> {
  const client = requireClient();
  await ensureActiveSession();

  let res = await client
    .from('property_images')
    .update({ is_flagged_for_review: flagged })
    .eq('id', imageId)
    .select('id')
    .maybeSingle();

  if (res.error && isMissingColumnError(res.error)) {
    res = await client
      .from('property_images')
      .update({ has_phone_warning: flagged })
      .eq('id', imageId)
      .select('id')
      .maybeSingle();
  }

  if (res.error) throw res.error;
  if (!res.data) {
    throw new Error(
      'لم يتم تحديث علامة الصورة (تحقق من صلاحيات الأدمن / RLS).'
    );
  }
}

// ---------- USERS & ROLES ----------
export async function fetchProfiles(): Promise<Profile[]> {
  const client = requireClient();
  const { data, error } = await client
    .from('profiles')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Profile[];
}

export async function updateUserRole(userId: string, role: UserRole): Promise<void> {
  const client = requireClient();
  const { error } = await client
    .from('profiles')
    .update({ role })
    .eq('id', userId);
  if (error) throw error;
}

export async function setUserBanStatus(params: {
  userId: string;
  isBanned: boolean;
  banReason?: string;
}): Promise<void> {
  const client = requireClient();
  const { error } = await client
    .from('profiles')
    .update({
      is_banned: params.isBanned,
      ban_reason: params.isBanned ? (params.banReason?.trim() || null) : null,
    })
    .eq('id', params.userId);
  if (error) throw error;
}

// ---------- MONITORED CONVERSATIONS & MESSAGES ----------
async function hydrateConversations(
  rows: Record<string, unknown>[]
): Promise<ConversationRecord[]> {
  if (rows.length === 0) return [];
  const client = requireClient();

  const propertyIds = Array.from(
    new Set(
      rows
        .map((r) => r.property_id)
        .filter((id): id is string => typeof id === 'string' && id.length > 0)
    )
  );
  const profileIds = Array.from(
    new Set(
      rows
        .flatMap((r) => [r.buyer_id, getConversationRecipientId(r)])
        .filter((id): id is string => typeof id === 'string' && id.length > 0)
    )
  );

  const [propsRes, profsRes] = await Promise.all([
    propertyIds.length > 0
      ? client
          .from('properties')
          .select('id, title, city, district')
          .in('id', propertyIds)
      : Promise.resolve({ data: [], error: null }),
    profileIds.length > 0
      ? client
          .from('profiles')
          .select('id, full_name, role, is_banned')
          .in('id', profileIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const propMap = new Map(
    ((propsRes.data ?? []) as Array<{ id: string; title: string; city: string; district: string }>).map(
      (p) => [p.id, p]
    )
  );
  const profMap = new Map(
    ((profsRes.data ?? []) as Array<{ id: string; full_name: string; role: UserRole; is_banned: boolean }>).map(
      (p) => [p.id, p]
    )
  );

  return rows.map((row) => {
    const normalized = normalizeConversationRow(row);
    return {
      ...normalized,
      property: propMap.get(normalized.property_id),
      buyer: profMap.get(normalized.buyer_id),
      counterparty: profMap.get(normalized.counterparty_id),
    };
  });
}

export async function fetchConversations(): Promise<ConversationRecord[]> {
  const client = requireClient();
  const { data, error } = await client
    .from('conversations')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) {
    if (isNoRowsError(error)) return [];
    throw error;
  }
  return hydrateConversations((data ?? []) as Record<string, unknown>[]);
}

export async function fetchMessages(conversationId: string): Promise<ChatMessage[]> {
  const client = requireClient();
  const { data, error } = await client
    .from('messages')
    .select('*')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true });
  if (error) {
    if (isNoRowsError(error)) return [];
    throw error;
  }

  const rows = ((data ?? []) as Record<string, unknown>[]).map(normalizeMessageRow);
  const senderIds = Array.from(
    new Set(rows.map((m) => m.sender_id).filter(Boolean))
  );
  if (senderIds.length === 0) return rows;

  const { data: senders, error: sendersError } = await client
    .from('profiles')
    .select('id, full_name, role')
    .in('id', senderIds);

  if (sendersError) {
    console.warn('[chats] senders hydration warning:', sendersError);
    return rows;
  }

  const senderMap = new Map(
    ((senders ?? []) as Array<{ id: string; full_name: string; role: UserRole }>).map(
      (s) => [s.id, s]
    )
  );

  return rows.map((m) => ({
    ...m,
    sender: senderMap.get(m.sender_id),
  }));
}

export async function updateConversationStatus(
  conversationId: string,
  status: ConversationStatus
): Promise<ConversationRecord> {
  const client = requireClient();
  await ensureActiveSession();

  const { data, error } = await client
    .from('conversations')
    .update({ status })
    .eq('id', conversationId)
    .select('*')
    .maybeSingle();

  if (error) {
    console.error('[admin-chat] updateConversationStatus failed:', {
      conversationId,
      status,
      error,
    });
    throw error;
  }
  if (!data) {
    throw new Error(
      'لم يتم تحديث حالة المحادثة (تحقق من صلاحيات الأدمن / سياسة UPDATE على جدول conversations).'
    );
  }
  return normalizeConversationRow(data as Record<string, unknown>);
}

export async function setAdminJoined(params: {
  conversationId: string;
  adminId: string;
  joined: boolean;
}): Promise<void> {
  const client = requireClient();
  const session = await ensureActiveSession();
  const effectiveAdminId = session.user.id;

  let res = await client
    .from('conversations')
    .update({
      admin_joined: params.joined,
      joined_admin_id: params.joined ? effectiveAdminId : null,
    })
    .eq('id', params.conversationId)
    .select('id')
    .maybeSingle();

  if (res.error && isMissingColumnError(res.error)) {
    res = await client
      .from('conversations')
      .update({ admin_joined: params.joined })
      .eq('id', params.conversationId)
      .select('id')
      .maybeSingle();
  }

  if (res.error) throw res.error;
  if (!res.data) {
    throw new Error(
      'لم يتم تحديث انضمام الإدارة (تحقق من صلاحيات الأدمن / سياسة UPDATE على جدول conversations).'
    );
  }
}

export async function sendAdminMessage(params: {
  conversationId: string;
  adminId: string;
  body: string;
}): Promise<ChatMessage> {
  const client = requireClient();
  const session = await ensureActiveSession();
  const effectiveAdminId = session.user.id;

  const trimmed = params.body.trim();
  if (!trimmed) {
    throw new Error('لا يمكن إرسال رسالة فارغة.');
  }

  const candidatePayloads: Array<Record<string, unknown>> = [
    {
      conversation_id: params.conversationId,
      sender_id: effectiveAdminId,
      sender_role: 'admin',
      body: trimmed,
    },
    {
      conversation_id: params.conversationId,
      sender_id: effectiveAdminId,
      sender_role: 'admin',
      content: trimmed,
    },
    {
      conversation_id: params.conversationId,
      sender_id: effectiveAdminId,
      body: trimmed,
    },
    {
      conversation_id: params.conversationId,
      sender_id: effectiveAdminId,
      content: trimmed,
    },
  ];

  let lastError: unknown = null;
  for (const payload of candidatePayloads) {
    const { data, error } = await client
      .from('messages')
      .insert(payload)
      .select('*')
      .maybeSingle();

    if (!error) {
      if (data) {
        return normalizeMessageRow(data as Record<string, unknown>);
      }
      return normalizeMessageRow({
        id: `local-${Date.now()}`,
        conversation_id: params.conversationId,
        sender_id: effectiveAdminId,
        sender_role: 'admin',
        body: trimmed,
        created_at: new Date().toISOString(),
      });
    }

    lastError = error;
    if (!isMissingColumnError(error)) {
      console.error('[admin-chat] insert message failed:', error);
      throw error;
    }
    console.warn('[admin-chat] column mismatch on messages insert, trying fallback:', error);
  }

  throw lastError ?? new Error('فشل إرسال رسالة الإدارة.');
}

// ---------- SUPPORT TICKETS (Admin) ----------
export async function fetchSupportTickets(): Promise<SupportTicketRecord[]> {
  const client = requireClient();
  const { data, error } = await client
    .from('support_tickets')
    .select(
      `
      *,
      user:profiles!support_tickets_user_id_fkey(id, full_name, role),
      property:properties!support_tickets_property_id_fkey(id, title, city)
      `
    )
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as SupportTicketRecord[];
}

export async function updateSupportTicket(params: {
  ticketId: string;
  status: SupportTicketStatus;
  adminNotes?: string;
}): Promise<void> {
  const client = requireClient();
  const { error } = await client
    .from('support_tickets')
    .update({
      status: params.status,
      admin_notes: params.adminNotes?.trim() || null,
    })
    .eq('id', params.ticketId);
  if (error) throw error;
}

// ---------- REALTIME SUBSCRIPTIONS ----------
export function subscribeAdminDashboardRealtime(callbacks: {
  onNotificationInsert: (record: NotificationRecord) => void;
  onPropertyChange: () => void;
  onConversationChange: () => void;
  onProfileChange: () => void;
  onSupportTicketChange: () => void;
}): RealtimeChannel | null {
  if (!supabase) return null;

  return supabase
    .channel('arkan-admin-dashboard')
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'notifications' },
      (payload) => {
        callbacks.onNotificationInsert(payload.new as NotificationRecord);
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'properties' },
      () => callbacks.onPropertyChange()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'conversations' },
      () => callbacks.onConversationChange()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'profiles' },
      () => callbacks.onProfileChange()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'support_tickets' },
      () => callbacks.onSupportTicketChange()
    )
    .subscribe();
}

export function subscribeConversationMessages(
  conversationId: string,
  onInsert: (message: ChatMessage) => void
): RealtimeChannel | null {
  if (!supabase) return null;

  return supabase
    .channel(`arkan-messages-${conversationId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: `conversation_id=eq.${conversationId}`,
      },
      (payload) => {
        onInsert(normalizeMessageRow(payload.new as Record<string, unknown>));
      }
    )
    .subscribe();
}

export function subscribeConversationUpdates(
  conversationId: string,
  onUpdate: (conversation: ConversationRecord) => void
): RealtimeChannel | null {
  if (!supabase) return null;

  return supabase
    .channel(`arkan-conversation-${conversationId}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'conversations',
        filter: `id=eq.${conversationId}`,
      },
      (payload) => {
        onUpdate(normalizeConversationRow(payload.new as Record<string, unknown>));
      }
    )
    .subscribe();
}

