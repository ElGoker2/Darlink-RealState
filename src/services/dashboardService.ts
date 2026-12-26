import type { RealtimeChannel, User } from '@supabase/supabase-js';
import { ensureActiveSession, supabase } from '../lib/supabase';
import {
  getConversationRecipientId,
  isDeletedAccountError,
  isMissingColumnError,
  isNetworkFailureError,
  isNoRowsError,
  normalizeConversationRow,
  normalizeMessageRow,
  normalizeNotificationRecord,
  normalizePropertyRecord,
} from '../lib/normalizers';
import { clearLocalUserVerified } from '../lib/verification';
import {
  clearAllLocalSessionArtifacts,
  clearLocalRoleOverride,
  hasKnownProfileSession,
  markKnownProfileSession,
} from '../lib/roleFallback';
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

export async function sendPasswordResetEmail(email: string): Promise<void> {
  const client = requireClient();
  const trimmed = email.trim();
  if (!trimmed) {
    throw new Error('يرجى إدخال البريد الإلكتروني أولاً.');
  }
  const redirectTo =
    typeof window !== 'undefined'
      ? `${window.location.origin}/set-password`
      : undefined;
  const { error } = await client.auth.resetPasswordForEmail(
    trimmed,
    redirectTo ? { redirectTo } : undefined
  );
  if (error) throw error;
}

export async function updateAccountPassword(password: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.auth.updateUser({ password });
  if (error) throw error;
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

export class StaleAuthSessionError extends Error {
  readonly code = 'STALE_AUTH_SESSION';
  constructor(message?: string) {
    super(
      message ??
        'Cached authentication session is no longer valid. Please sign in again.'
    );
    this.name = 'StaleAuthSessionError';
  }
}

/**
 * Fetches the authenticated user's profile with up to 3 retry attempts (~400ms delay)
 * so database triggers immediately after signup never cause a false error.
 * If the row is still missing, validates that the auth user actually exists on the
 * server before attempting a safe fallback profile upsert (strictly 'buyer' or 'seller').
 */
export async function fetchOrBootstrapProfile(user: User): Promise<Profile> {
  const client = requireClient();

  const trustDbProfile = (fetched: Profile): Profile => {
    clearLocalRoleOverride(fetched.id);
    return fetched;
  };

  const fetchProfileRow = async () =>
    client.from('profiles').select('*').eq('id', user.id).maybeSingle();

  const initialRes = await fetchProfileRow();
  if (initialRes.error) {
    if (initialRes.error.code === '42501') {
      throw new DatabaseGrantsError();
    }
    console.error('[profiles] fetch error on attempt 1', initialRes.error);
  } else if (initialRes.data) {
    const loaded = initialRes.data as Profile;
    markKnownProfileSession(loaded.id);
    return trustDbProfile(loaded);
  }

  // Verify against Supabase Auth server immediately if profile row is missing:
  // prevents unnecessary retry delay when auth user was deleted and prevents
  // fallback upsert from resurrecting a deleted profile.
  const { data: authCheck, error: authCheckError } = await client.auth.getUser();
  if (authCheckError && isNetworkFailureError(authCheckError)) {
    throw authCheckError;
  }
  if (authCheckError || !authCheck.user || authCheck.user.id !== user.id) {
    await client.auth.signOut({ scope: 'local' }).catch(() => undefined);
    clearAllLocalSessionArtifacts(user.id);
    throw new StaleAuthSessionError();
  }

  // If this browser already had an active profile for this user and it is now gone,
  // treat the account/profile as deleted instead of re-creating it via fallback upsert.
  if (!initialRes.error && hasKnownProfileSession(user.id)) {
    await client.auth.signOut({ scope: 'local' }).catch(() => undefined);
    clearAllLocalSessionArtifacts(user.id);
    throw new StaleAuthSessionError();
  }

  // New sign-up or first-time session: allow handle_new_user trigger a brief moment.
  for (let attempt = 1; attempt < 3; attempt += 1) {
    await delay(400);
    const { data, error } = await fetchProfileRow();

    if (error) {
      if (error.code === '42501') {
        throw new DatabaseGrantsError();
      }
      console.error('[profiles] fetch error on attempt', attempt + 1, error);
      if (attempt === 2) throw error;
    } else if (data) {
      const loaded = data as Profile;
      markKnownProfileSession(loaded.id);
      return trustDbProfile(loaded);
    }
  }

  if (initialRes.error) {
    throw initialRes.error;
  }

  const verifiedUser = authCheck.user;
  const meta = verifiedUser.user_metadata ?? user.user_metadata ?? {};
  const rawRole = typeof meta.role === 'string' ? meta.role : 'buyer';
  const safeRole: UserRole = rawRole === 'seller' ? 'seller' : 'buyer';
  const fullName =
    typeof meta.full_name === 'string' && meta.full_name.trim()
      ? meta.full_name.trim()
      : (verifiedUser.email?.split('@')[0] ?? 'مستخدم Darlink');

  const upsertPayload: Record<string, unknown> = {
    id: verifiedUser.id,
    full_name: fullName,
    role: safeRole,
    ...(verifiedUser.email ? { email: verifiedUser.email } : {}),
  };

  let { data: upserted, error: upsertError } = await client
    .from('profiles')
    .upsert(upsertPayload, { onConflict: 'id' })
    .select('*')
    .single();

  if (upsertError && isMissingColumnError(upsertError)) {
    const fallbackRes = await client
      .from('profiles')
      .upsert(
        {
          id: verifiedUser.id,
          full_name: fullName,
          role: safeRole,
        },
        { onConflict: 'id' }
      )
      .select('*')
      .single();
    upserted = fallbackRes.data;
    upsertError = fallbackRes.error;
  }

  if (upsertError) {
    if (upsertError.code === '42501') {
      throw new DatabaseGrantsError();
    }
    if (upsertError.code === '23503' || isDeletedAccountError(upsertError)) {
      await client.auth.signOut({ scope: 'local' }).catch(() => undefined);
      clearAllLocalSessionArtifacts(user.id);
      throw new StaleAuthSessionError();
    }
    console.error('[profiles] fallback upsert error', upsertError);
    throw upsertError;
  }

  const created = upserted as Profile;
  markKnownProfileSession(created.id);
  return trustDbProfile(created);
}

/**
 * Verifies against Supabase Auth + public.profiles whether the currently signed-in
 * user still exists. Returns 'unknown' on transient network/permission glitches so
 * offline tabs are never falsely signed out.
 */
export async function verifySessionAccountActive(
  userId: string
): Promise<'active' | 'deleted' | 'unknown'> {
  if (!supabase || !userId) return 'unknown';

  try {
    const { data: authRes, error: authErr } = await supabase.auth.getUser();
    if (authErr) {
      if (isNetworkFailureError(authErr)) return 'unknown';
      if (isDeletedAccountError(authErr)) return 'deleted';
      return 'unknown';
    }
    if (!authRes.user || authRes.user.id !== userId) {
      return 'deleted';
    }

    const { data: profileRow, error: profileErr } = await supabase
      .from('profiles')
      .select('id')
      .eq('id', userId)
      .maybeSingle();

    if (profileErr) {
      return 'unknown';
    }
    if (!profileRow) {
      return 'deleted';
    }

    return 'active';
  } catch (err) {
    if (isNetworkFailureError(err)) return 'unknown';
    return isDeletedAccountError(err) ? 'deleted' : 'unknown';
  }
}

export function subscribeSelfProfileRealtime(
  userId: string,
  callbacks: {
    onProfileUpdated: (patch: Partial<Profile>) => void;
    onProfileDeleted: () => void;
  }
): RealtimeChannel | null {
  if (!supabase || !userId) return null;

  return supabase
    .channel(`darlink-self-profile-${userId}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'profiles',
        filter: `id=eq.${userId}`,
      },
      (payload) => {
        if (payload.new && typeof payload.new === 'object') {
          callbacks.onProfileUpdated(payload.new as Partial<Profile>);
        }
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'DELETE',
        schema: 'public',
        table: 'profiles',
        filter: `id=eq.${userId}`,
      },
      () => {
        callbacks.onProfileDeleted();
      }
    )
    .subscribe();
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
  return ((data ?? []) as Record<string, unknown>[]).map(
    normalizeNotificationRecord
  );
}

export async function markNotificationRead(id: string): Promise<void> {
  const client = requireClient();
  await ensureActiveSession();
  const { data, error } = await client
    .from('notifications')
    .update({ is_read: true })
    .eq('id', id)
    .select('id')
    .maybeSingle();
  if (error) throw error;
  if (!data) {
    throw new Error(
      'لم يتم تحديث حالة الإشعار (تحقق من صلاحيات الأدمن / RLS على جدول notifications).'
    );
  }
}

export async function markAllNotificationsRead(): Promise<void> {
  const client = requireClient();
  await ensureActiveSession();
  const { error } = await client
    .from('notifications')
    .update({ is_read: true })
    .eq('is_read', false);
  if (error) throw error;
}

const ENTITY_TYPE_TO_NOTIFICATION_TYPE: Record<
  'profile' | 'property' | 'conversation',
  NotificationRecord['type']
> = {
  profile: 'new_signup',
  property: 'property_pending',
  conversation: 'chat_violation',
};

export async function markEntityNotificationsRead(
  entityType: 'profile' | 'property' | 'conversation',
  entityId: string
): Promise<void> {
  if (!entityId) return;
  const client = requireClient();
  const notifType = ENTITY_TYPE_TO_NOTIFICATION_TYPE[entityType];
  const { error } = await client
    .from('notifications')
    .update({ is_read: true })
    .eq('reference_id', entityId)
    .eq('type', notifType)
    .eq('is_read', false);
  if (error) {
    console.warn('[admin] markEntityNotificationsRead warning:', error);
  }
}

// ---------- PROPERTIES ----------
export async function fetchProperties(
  status?: PropertyStatus | 'all'
): Promise<PropertyRecord[]> {
  const client = requireClient();

  const runQuery = (includeVerified: boolean) => {
    const verifiedCol = includeVerified ? ', is_verified' : '';
    let query = client
      .from('properties')
      .select(
        `
        *,
        owner:profiles!properties_owner_id_fkey(id, full_name, role, avatar_url, is_banned${verifiedCol}),
        broker:profiles!properties_broker_id_fkey(id, full_name, role, avatar_url${verifiedCol}),
        property_images(*)
        `
      )
      .order('created_at', { ascending: false });

    if (status && status !== 'all') {
      query = query.eq('status', status);
    }
    return query;
  };

  let res = await runQuery(true);
  if (
    res.error &&
    (isMissingColumnError(res.error) || res.error.code === '42501')
  ) {
    console.warn(
      '[admin] fetchProperties could not read profiles.is_verified; retrying without it. Run supabase/004_fix_grants.sql:',
      res.error
    );
    res = await runQuery(false);
  }

  if (res.error) throw res.error;
  return ((res.data ?? []) as Record<string, unknown>[]).map(normalizePropertyRecord);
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
  imagesCheckedNoPhone?: boolean;
}): Promise<void> {
  const client = requireClient();
  await ensureActiveSession();

  const reviewPayload: Record<string, unknown> = {
    status: params.decision,
    rejection_reason:
      params.decision === 'rejected'
        ? (params.rejectionReason?.trim() || null)
        : null,
  };

  let res = await client
    .from('properties')
    .update(reviewPayload)
    .eq('id', params.propertyId)
    .select('id')
    .maybeSingle();

  if (res.error && isMissingColumnError(res.error)) {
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

  // Collect associated property & deed storage paths before cascading DB deletion
  const { data: imageRows } = await client
    .from('property_images')
    .select('storage_path')
    .eq('property_id', propertyId);

  const storagePaths = (imageRows ?? [])
    .map((row) => row.storage_path)
    .filter((p): p is string => typeof p === 'string' && p.trim().length > 0);

  let deleteRes = await client
    .from('properties')
    .delete()
    .eq('id', propertyId)
    .select('id')
    .maybeSingle();

  // Fallback FK cleanup if live database lacks ON DELETE CASCADE on any child table
  if (deleteRes.error?.code === '23503') {
    await client
      .from('support_tickets')
      .update({ property_id: null })
      .eq('property_id', propertyId);

    const { data: convRows } = await client
      .from('conversations')
      .select('id')
      .eq('property_id', propertyId);

    const convIds = (convRows ?? [])
      .map((row) => row.id)
      .filter((id): id is string => typeof id === 'string' && id.length > 0);

    if (convIds.length > 0) {
      await client.from('messages').delete().in('conversation_id', convIds);
      await client.from('conversations').delete().in('id', convIds);
    }

    await client
      .from('property_images')
      .delete()
      .eq('property_id', propertyId);

    deleteRes = await client
      .from('properties')
      .delete()
      .eq('id', propertyId)
      .select('id')
      .maybeSingle();
  }

  if (deleteRes.error) throw deleteRes.error;
  if (!deleteRes.data) {
    throw new Error(
      'لم يتم حذف العقار (تحقق من صلاحيات الأدمن / سياسة DELETE على جدول properties).'
    );
  }

  if (storagePaths.length > 0) {
    const { error: storageError } = await client.storage
      .from('property-images')
      .remove(storagePaths);
    if (storageError) {
      console.warn('[admin] storage cleanup partial warning:', storageError);
    }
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
  await ensureActiveSession();
  const { data, error } = await client
    .from('profiles')
    .update({ role })
    .eq('id', userId)
    .select('id')
    .maybeSingle();
  if (error) throw error;
  if (!data) {
    throw new Error(
      'لم يتم تعديل صلاحية المستخدم (تحقق من صلاحيات الأدمن / RLS على جدول profiles).'
    );
  }
}

export async function setUserBanStatus(params: {
  userId: string;
  isBanned: boolean;
  banReason?: string;
}): Promise<void> {
  const client = requireClient();
  await ensureActiveSession();
  const { data, error } = await client
    .from('profiles')
    .update({
      is_banned: params.isBanned,
      ban_reason: params.isBanned ? (params.banReason?.trim() || null) : null,
    })
    .eq('id', params.userId)
    .select('id')
    .maybeSingle();
  if (error) throw error;
  if (!data) {
    throw new Error(
      'لم يتم تحديث حالة الحظر للمستخدم (تحقق من صلاحيات الأدمن / RLS على جدول profiles).'
    );
  }
}

export async function setUserVerifiedStatus(
  userId: string,
  isVerified: boolean
): Promise<{ persistedToDb: true; isVerified: boolean }> {
  const client = requireClient();
  await ensureActiveSession();

  const { data, error } = await client
    .from('profiles')
    .update({ is_verified: isVerified })
    .eq('id', userId)
    .select('id, is_verified')
    .maybeSingle();

  if (error) {
    if (isMissingColumnError(error)) {
      throw new Error(
        'عمود is_verified غير موجود في جدول profiles. يرجى تشغيل ملف supabase/004_fix_grants.sql في Supabase SQL Editor لحفظ التوثيق لجميع الأجهزة.'
      );
    }
    throw error;
  }

  if (!data) {
    throw new Error(
      'لم يتم تحديث حالة التوثيق في قاعدة البيانات (تحقق من صلاحيات الأدمن / سياسة RLS على جدول profiles).'
    );
  }

  clearLocalUserVerified(userId);
  return { persistedToDb: true, isVerified: Boolean(data.is_verified) };
}

// ---------- MONITORED CONVERSATIONS & MESSAGES ----------
async function hydrateConversations(
  rows: Record<string, unknown>[]
): Promise<ConversationRecord[]> {
  if (rows.length === 0) return [];
  const client = requireClient();

  const convIds = Array.from(
    new Set(
      rows
        .map((r) => r.id)
        .filter((id): id is string => typeof id === 'string' && id.length > 0)
    )
  );
  const propertyIds = Array.from(
    new Set(
      rows
        .map((r) => r.property_id)
        .filter((id): id is string => typeof id === 'string' && id.length > 0)
    )
  );

  let flaggedMsgs: Array<{
    conversation_id: string;
    sender_id: string;
    sender_role: string;
    flag_reason: string | null;
    created_at: string;
  }> = [];

  if (convIds.length > 0) {
    const { data: rawFlaggedData, error: flaggedError } = await client
      .from('messages')
      .select('conversation_id, sender_id, sender_role, flag_reason, created_at')
      .in('conversation_id', convIds)
      .or('is_flagged.eq.true,is_blocked.eq.true')
      .order('created_at', { ascending: false });

    if (flaggedError) {
      throw flaggedError;
    }

    if (Array.isArray(rawFlaggedData)) {
      flaggedMsgs = (rawFlaggedData as Record<string, unknown>[]).map((m) => ({
        conversation_id:
          typeof m.conversation_id === 'string' ? m.conversation_id : '',
        sender_id: typeof m.sender_id === 'string' ? m.sender_id : '',
        sender_role:
          typeof m.sender_role === 'string' ? m.sender_role : 'buyer',
        flag_reason:
          typeof m.flag_reason === 'string' ? m.flag_reason : null,
        created_at:
          typeof m.created_at === 'string'
            ? m.created_at
            : new Date().toISOString(),
      }));
    }
  }

  const profileIds = Array.from(
    new Set(
      [
        ...rows.flatMap((r) => [r.buyer_id, getConversationRecipientId(r)]),
        ...flaggedMsgs.map((m) => m.sender_id),
      ].filter((id): id is string => typeof id === 'string' && id.length > 0)
    )
  );

  const fetchHydrationProfiles = async (): Promise<{
    data: Array<{ id: string; full_name: string; role: UserRole; is_banned: boolean; is_verified?: boolean }> | null;
    error: unknown;
  }> => {
    if (profileIds.length === 0) return { data: [], error: null };
    const primaryRes = await client
      .from('profiles')
      .select('id, full_name, role, is_banned, is_verified')
      .in('id', profileIds);
    if (
      primaryRes.error &&
      (isMissingColumnError(primaryRes.error) || primaryRes.error.code === '42501')
    ) {
      console.warn(
        '[admin-chat] profiles.is_verified unavailable during hydration; retrying without it:',
        primaryRes.error
      );
      const fallbackRes = await client
        .from('profiles')
        .select('id, full_name, role, is_banned')
        .in('id', profileIds);
      return {
        data: (fallbackRes.data ?? null) as Array<{ id: string; full_name: string; role: UserRole; is_banned: boolean; is_verified?: boolean }> | null,
        error: fallbackRes.error,
      };
    }
    return {
      data: (primaryRes.data ?? null) as Array<{ id: string; full_name: string; role: UserRole; is_banned: boolean; is_verified?: boolean }> | null,
      error: primaryRes.error,
    };
  };

  const [propsRes, profsRes] = await Promise.all([
    propertyIds.length > 0
      ? client
          .from('properties')
          .select('id, title, city, district, owner_id')
          .in('id', propertyIds)
      : Promise.resolve({ data: [], error: null }),
    fetchHydrationProfiles(),
  ]);

  if (propsRes.error) {
    console.warn('[admin-chat] properties hydration warning:', propsRes.error);
  }
  if (profsRes.error) {
    console.warn('[admin-chat] profiles hydration warning:', profsRes.error);
  }

  const propMap = new Map(
    ((propsRes.data ?? []) as Array<{ id: string; title: string; city: string; district: string; owner_id?: string }>).map(
      (p) => [p.id, p]
    )
  );
  const profMap = new Map(
    ((profsRes.data ?? []) as Array<{ id: string; full_name: string; role: UserRole; is_banned: boolean; is_verified?: boolean }>).map(
      (p) => [p.id, p]
    )
  );

  const flaggedByConv = new Map<
    string,
    {
      count: number;
      senders: Array<{
        id: string;
        name: string;
        role: string;
        reason: string;
        created_at: string;
      }>;
    }
  >();

  for (const m of flaggedMsgs) {
    if (!m.conversation_id) continue;
    const entry = flaggedByConv.get(m.conversation_id) ?? {
      count: 0,
      senders: [],
    };
    entry.count += 1;
    if (
      m.sender_id &&
      !entry.senders.some((s) => s.id === m.sender_id)
    ) {
      const senderProf = profMap.get(m.sender_id);
      entry.senders.push({
        id: m.sender_id,
        name: senderProf?.full_name || '—',
        role: m.sender_role,
        reason: m.flag_reason || '',
        created_at: m.created_at,
      });
    }
    flaggedByConv.set(m.conversation_id, entry);
  }

  return rows.map((row) => {
    const normalized = normalizeConversationRow(row);
    const flaggedInfo = flaggedByConv.get(normalized.id);
    return {
      ...normalized,
      has_violation: normalized.has_violation,
      violation_count: flaggedInfo?.count ?? (normalized.has_violation ? 1 : 0),
      violation_senders: flaggedInfo?.senders ?? [],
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
    .order('last_message_at', { ascending: false });

  if (error) {
    if (isNoRowsError(error)) return [];
    throw error;
  }
  return hydrateConversations((data ?? []) as Record<string, unknown>[]);
}

export async function fetchMessages(conversationId: string): Promise<ChatMessage[]> {
  if (!conversationId) return [];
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

export async function resolveConversationViolation(
  conversationId: string
): Promise<void> {
  if (!conversationId) return;
  const client = requireClient();
  await ensureActiveSession();

  const { error } = await client
    .from('conversations')
    .update({ has_violation: false })
    .eq('id', conversationId);

  if (error) {
    if (isMissingColumnError(error)) return;
    console.error('[admin-chat] resolveConversationViolation failed:', {
      conversationId,
      error,
    });
    throw error;
  }
}

export async function updateConversationStatus(
  conversationId: string,
  status: ConversationStatus
): Promise<ConversationRecord> {
  const client = requireClient();
  await ensureActiveSession();

  const payload: Record<string, unknown> =
    status === 'closed_by_admin'
      ? { status, has_violation: false }
      : { status };

  let { data, error } = await client
    .from('conversations')
    .update(payload)
    .eq('id', conversationId)
    .select('*')
    .maybeSingle();

  if (error && status === 'closed_by_admin' && isMissingColumnError(error)) {
    ({ data, error } = await client
      .from('conversations')
      .update({ status })
      .eq('id', conversationId)
      .select('*')
      .maybeSingle());
  }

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

let adminMessageHasSenderRole = true;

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

  const buildPayload = (includeSenderRole: boolean): Record<string, unknown> => ({
    conversation_id: params.conversationId,
    sender_id: effectiveAdminId,
    ...(includeSenderRole ? { sender_role: 'admin' } : {}),
    content: trimmed,
  });

  let res = await client
    .from('messages')
    .insert(buildPayload(adminMessageHasSenderRole))
    .select('*')
    .maybeSingle();

  if (
    res.error &&
    adminMessageHasSenderRole &&
    isMissingColumnError(res.error) &&
    String(res.error.message ?? '').includes('sender_role')
  ) {
    adminMessageHasSenderRole = false;
    res = await client
      .from('messages')
      .insert(buildPayload(false))
      .select('*')
      .maybeSingle();
  }

  if (res.error) {
    console.error('[admin-chat] insert message failed:', res.error);
    throw res.error;
  }

  if (res.data) {
    return normalizeMessageRow(res.data as Record<string, unknown>);
  }

  console.warn(
    '[admin-chat] message INSERT succeeded without returning row (check SELECT RLS policy on messages).',
    { conversationId: params.conversationId, effectiveAdminId }
  );
  return normalizeMessageRow({
    id: `local-${Date.now()}`,
    conversation_id: params.conversationId,
    sender_id: effectiveAdminId,
    sender_role: 'admin',
    content: trimmed,
    created_at: new Date().toISOString(),
  });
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
  await ensureActiveSession();
  const { data, error } = await client
    .from('support_tickets')
    .update({
      status: params.status,
      admin_notes: params.adminNotes?.trim() || null,
    })
    .eq('id', params.ticketId)
    .select('id')
    .maybeSingle();
  if (error) throw error;
  if (!data) {
    throw new Error(
      'لم يتم تحديث تذكرة الدعم (تحقق من صلاحيات الأدمن / RLS على جدول support_tickets).'
    );
  }
}

// ---------- REALTIME SUBSCRIPTIONS ----------
export function subscribeAdminDashboardRealtime(callbacks: {
  onNotificationInsert: (record: NotificationRecord) => void;
  onNotificationsChange?: () => void;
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
        callbacks.onNotificationInsert(
          normalizeNotificationRecord(payload.new as Record<string, unknown>)
        );
      }
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'notifications' },
      () => callbacks.onNotificationsChange?.()
    )
    .on(
      'postgres_changes',
      { event: 'DELETE', schema: 'public', table: 'notifications' },
      () => callbacks.onNotificationsChange?.()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'properties' },
      () => callbacks.onPropertyChange()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'property_images' },
      () => callbacks.onPropertyChange()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'conversations' },
      () => callbacks.onConversationChange()
    )
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'messages' },
      () => callbacks.onConversationChange()
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'messages' },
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
  callbacks: {
    onMessageInsert: (message: ChatMessage) => void;
    onMessageUpdate?: (message: ChatMessage) => void;
  }
): RealtimeChannel | null {
  if (!supabase || !conversationId) return null;

  return supabase
    .channel(`darlink-conversation-${conversationId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: `conversation_id=eq.${conversationId}`,
      },
      (payload) => {
        callbacks.onMessageInsert(
          normalizeMessageRow(payload.new as Record<string, unknown>)
        );
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'messages',
        filter: `conversation_id=eq.${conversationId}`,
      },
      (payload) => {
        callbacks.onMessageUpdate?.(
          normalizeMessageRow(payload.new as Record<string, unknown>)
        );
      }
    )
    .subscribe();
}

export function subscribeConversationUpdates(
  conversationId: string,
  onConversationUpdate: (conversation: ConversationRecord) => void
): RealtimeChannel | null {
  if (!supabase || !conversationId) return null;

  return supabase
    .channel(`darlink-conversation-meta-${conversationId}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'conversations',
        filter: `id=eq.${conversationId}`,
      },
      (payload) => {
        if (payload.new && typeof payload.new === 'object') {
          onConversationUpdate(
            normalizeConversationRow(payload.new as Record<string, unknown>)
          );
        }
      }
    )
    .subscribe();
}
