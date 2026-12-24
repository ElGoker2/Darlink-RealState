import type { RealtimeChannel } from '@supabase/supabase-js';
import { ensureActiveSession, supabase } from '../lib/supabase';
import { inspectMessageAntiLeak } from '../lib/antiLeak';
import {
  getConversationRecipientId,
  isMissingColumnError,
  isNoRowsError,
  normalizeConversationRow,
  normalizeMessageRow,
  normalizePropertyRecord,
} from '../lib/normalizers';
import type { Locale } from '../contexts/AppPreferencesContext';
import type {
  ChatMessage,
  ConversationRecord,
  FinishingStatus,
  Orientation,
  PaymentTerms,
  PropertyRecord,
  PropertyType,
  UserPrivateDetails,
} from '../types/database';

function requireClient() {
  if (!supabase) {
    throw new Error('لم يتم ضبط إعدادات الاتصال بالخدمة.');
  }
  return supabase;
}

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;

export async function signUpUserAccount(params: {
  email: string;
  password: string;
  fullName: string;
  role: 'buyer' | 'seller';
}) {
  const client = requireClient();
  const { data, error } = await client.auth.signUp({
    email: params.email.trim(),
    password: params.password,
    options: {
      data: {
        full_name: params.fullName.trim(),
        role: params.role === 'seller' ? 'seller' : 'buyer',
      },
    },
  });
  if (error) throw error;
  return data;
}

/** Regular users may only switch between 'buyer' and 'seller'. */
export async function updateMyAccountRole(
  userId: string,
  role: 'buyer' | 'seller'
): Promise<void> {
  const client = requireClient();
  await ensureActiveSession();
  const { error } = await client
    .from('profiles')
    .update({ role })
    .eq('id', userId);
  if (error) throw error;
}

export async function updateMyFullName(
  userId: string,
  fullName: string
): Promise<void> {
  const client = requireClient();
  await ensureActiveSession();
  const { error } = await client
    .from('profiles')
    .update({ full_name: fullName.trim() })
    .eq('id', userId);
  if (error) throw error;
}

export async function uploadAvatarAndSaveProfile(
  userId: string,
  file: File
): Promise<string> {
  const client = requireClient();
  await ensureActiveSession();
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    throw new Error(`صيغة الصورة غير مدعومة: ${file.name}`);
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    throw new Error(`حجم الصورة يتجاوز 5 ميجابايت: ${file.name}`);
  }

  const ext =
    file.type === 'image/png'
      ? 'png'
      : file.type === 'image/webp'
        ? 'webp'
        : 'jpg';
  const path = `avatars/${userId}/avatar_${Date.now()}.${ext}`;

  const { error: uploadError } = await client.storage
    .from('property-images')
    .upload(path, file, {
      contentType: file.type,
      upsert: true,
    });
  if (uploadError) throw uploadError;

  const { data: publicData } = client.storage
    .from('property-images')
    .getPublicUrl(path);

  const avatarUrl = publicData.publicUrl;
  const { error: updateError } = await client
    .from('profiles')
    .update({ avatar_url: avatarUrl })
    .eq('id', userId);
  if (updateError) throw updateError;

  return avatarUrl;
}

export async function fetchMyPrivateDetails(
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

export async function saveMyPrivateDetails(params: {
  userId: string;
  fullName?: string;
  nationalId: string;
  phone: string;
}): Promise<void> {
  const client = requireClient();
  await ensureActiveSession();
  const trimmedName = params.fullName?.trim();

  let res = await client.from('user_private_details').upsert({
    user_id: params.userId,
    ...(trimmedName ? { full_name: trimmedName } : {}),
    national_id: params.nationalId.trim(),
    phone: params.phone.trim(),
  });

  if (res.error && isMissingColumnError(res.error)) {
    res = await client.from('user_private_details').upsert({
      user_id: params.userId,
      national_id: params.nationalId.trim(),
      phone: params.phone.trim(),
    });
  }

  if (res.error) throw res.error;

  if (trimmedName) {
    const { error: nameError } = await client
      .from('profiles')
      .update({ full_name: trimmedName })
      .eq('id', params.userId);
    if (nameError) {
      console.error('[profiles] sync full_name failed', nameError);
    }
  }
}

export interface BuyerPropertyFilters {
  city?: string;
  orientation?: Orientation | '';
  propertyType?: PropertyType | '';
  minPrice?: number;
  maxPrice?: number;
  minRooms?: number;
}

export async function fetchApprovedProperties(
  filters: BuyerPropertyFilters = {}
): Promise<PropertyRecord[]> {
  const client = requireClient();
  let query = client
    .from('properties')
    .select(
      `
      *,
      owner:profiles!properties_owner_id_fkey(id, full_name, role),
      broker:profiles!properties_broker_id_fkey(id, full_name, role),
      property_images(*)
      `
    )
    .eq('status', 'approved');

  if (filters.city && filters.city.trim()) {
    query = query.ilike('city', `%${filters.city.trim()}%`);
  }
  if (filters.orientation) {
    query = query.eq('orientation', filters.orientation);
  }
  if (filters.propertyType) {
    query = query.eq('property_type', filters.propertyType);
  }
  if (filters.minPrice && filters.minPrice > 0) {
    query = query.gte('price', filters.minPrice);
  }
  if (filters.maxPrice && filters.maxPrice > 0) {
    query = query.lte('price', filters.maxPrice);
  }
  if (filters.minRooms && filters.minRooms > 0) {
    query = query.gte('rooms', filters.minRooms);
  }

  const { data, error } = await query.order('created_at', { ascending: false });
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map(normalizePropertyRecord);
}

export async function fetchMySubmittedProperties(
  ownerId: string
): Promise<PropertyRecord[]> {
  const client = requireClient();
  const { data, error } = await client
    .from('properties')
    .select(
      `
      *,
      property_images(*)
      `
    )
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map(normalizePropertyRecord);
}

export async function submitPropertyWithImages(params: {
  ownerId: string;
  title: string;
  description: string;
  propertyType: PropertyType;
  price: number;
  paymentTerms: PaymentTerms;
  areaSqm: number;
  rooms: number;
  bathrooms: number;
  floorNumber: number;
  finishingStatus: FinishingStatus;
  city: string;
  district: string;
  fullAddress: string;
  orientation: Orientation;
  files: File[];
  flaggedFileIndexes?: Set<number>;
}): Promise<string> {
  const client = requireClient();
  await ensureActiveSession();

  for (const file of params.files) {
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      throw new Error(`صيغة الصورة غير مدعومة: ${file.name}`);
    }
    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      throw new Error(`حجم الصورة يتجاوز 5 ميجابايت: ${file.name}`);
    }
  }

  const { data: inserted, error: insertError } = await client
    .from('properties')
    .insert({
      owner_id: params.ownerId,
      title: params.title.trim(),
      description: params.description.trim(),
      property_type: params.propertyType,
      price: params.price,
      payment_terms: params.paymentTerms,
      area_sqm: params.areaSqm,
      rooms: params.rooms,
      bathrooms: params.bathrooms,
      floor_number: params.floorNumber,
      finishing_status: params.finishingStatus,
      city: params.city.trim(),
      district: params.district.trim(),
      full_address: params.fullAddress.trim(),
      orientation: params.orientation,
      status: 'pending_review',
    })
    .select('id')
    .single();

  if (insertError) throw insertError;
  const propertyId = (inserted as { id: string }).id;

  for (let i = 0; i < params.files.length; i += 1) {
    const file = params.files[i];
    const ext =
      file.type === 'image/png'
        ? 'png'
        : file.type === 'image/webp'
          ? 'webp'
          : 'jpg';
    const path = `${params.ownerId}/${propertyId}/${Date.now()}_${i}.${ext}`;

    const { error: uploadError } = await client.storage
      .from('property-images')
      .upload(path, file, {
        contentType: file.type,
        upsert: false,
      });
    if (uploadError) throw uploadError;

    const { data: publicData } = client.storage
      .from('property-images')
      .getPublicUrl(path);

    const flagged = params.flaggedFileIndexes?.has(i) ?? false;
    const imageCandidates: Array<Record<string, unknown>> = [
      {
        property_id: propertyId,
        storage_path: path,
        public_url: publicData.publicUrl,
        sort_order: i,
        is_cover: i === 0,
        is_flagged_for_review: flagged,
      },
      {
        property_id: propertyId,
        storage_path: path,
        image_url: publicData.publicUrl,
        display_order: i,
        has_phone_warning: flagged,
        admin_verified_clean: false,
      },
      {
        property_id: propertyId,
        storage_path: path,
        image_url: publicData.publicUrl,
        sort_order: i,
        is_cover: i === 0,
      },
      {
        property_id: propertyId,
        storage_path: path,
        sort_order: i,
        is_cover: i === 0,
      },
    ];

    let imgInserted = false;
    let lastImgError: unknown = null;
    for (const candidate of imageCandidates) {
      const { error: imgRowError } = await client
        .from('property_images')
        .insert(candidate);
      if (!imgRowError) {
        imgInserted = true;
        break;
      }
      lastImgError = imgRowError;
      if (!isMissingColumnError(imgRowError)) {
        throw imgRowError;
      }
    }
    if (!imgInserted && lastImgError) {
      throw lastImgError;
    }
  }

  return propertyId;
}

async function hydrateUserConversations(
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

  if (propsRes.error) {
    console.warn('[chats] properties hydration warning:', propsRes.error);
  }
  if (profsRes.error) {
    console.warn('[chats] profiles hydration warning:', profsRes.error);
  }

  const propMap = new Map(
    ((propsRes.data ?? []) as Array<{ id: string; title: string; city: string; district: string }>).map(
      (p) => [p.id, p]
    )
  );
  const profMap = new Map(
    ((profsRes.data ?? []) as Array<{ id: string; full_name: string; role: 'buyer' | 'seller' | 'broker' | 'admin'; is_banned: boolean }>).map(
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

export async function fetchMyConversations(
  userId: string
): Promise<ConversationRecord[]> {
  const client = requireClient();

  // Primary query matches schema/RLS: buyer_id = auth.uid() or recipient_id = auth.uid()
  let res = await client
    .from('conversations')
    .select('*')
    .or(`buyer_id.eq.${userId},recipient_id.eq.${userId}`)
    .order('created_at', { ascending: false });

  // Fallback for schemas using counterparty_id instead of recipient_id
  if (res.error && isMissingColumnError(res.error)) {
    res = await client
      .from('conversations')
      .select('*')
      .or(`buyer_id.eq.${userId},counterparty_id.eq.${userId}`)
      .order('created_at', { ascending: false });
  }

  if (res.error) {
    if (isNoRowsError(res.error)) return [];
    throw res.error;
  }

  const rows = (res.data ?? []) as Record<string, unknown>[];
  if (rows.length === 0) return [];
  return hydrateUserConversations(rows);
}

export async function startOrGetConversation(params: {
  buyerId: string;
  propertyId: string;
  counterpartyId: string;
  counterpartyType: 'broker' | 'owner';
}): Promise<ConversationRecord> {
  const client = requireClient();
  await ensureActiveSession();
  if (params.buyerId === params.counterpartyId) {
    throw new Error('لا يمكنك بدء محادثة مع نفسك.');
  }

  // Try matching existing conversation using recipient_id first, then counterparty_id
  let existingRes = await client
    .from('conversations')
    .select('*')
    .eq('property_id', params.propertyId)
    .eq('buyer_id', params.buyerId)
    .eq('recipient_id', params.counterpartyId)
    .maybeSingle();

  let usesRecipientId = true;

  if (existingRes.error && isMissingColumnError(existingRes.error)) {
    usesRecipientId = false;
    existingRes = await client
      .from('conversations')
      .select('*')
      .eq('property_id', params.propertyId)
      .eq('buyer_id', params.buyerId)
      .eq('counterparty_id', params.counterpartyId)
      .maybeSingle();
  }

  if (existingRes.error && !isNoRowsError(existingRes.error)) {
    throw existingRes.error;
  }

  if (existingRes.data) {
    const [hydrated] = await hydrateUserConversations([
      existingRes.data as Record<string, unknown>,
    ]);
    return hydrated;
  }

  const payload: Record<string, unknown> = usesRecipientId
    ? {
        property_id: params.propertyId,
        buyer_id: params.buyerId,
        recipient_id: params.counterpartyId,
        counterparty_type: params.counterpartyType,
      }
    : {
        property_id: params.propertyId,
        buyer_id: params.buyerId,
        counterparty_id: params.counterpartyId,
        counterparty_type: params.counterpartyType,
      };

  let createdRes = await client
    .from('conversations')
    .insert(payload)
    .select('*')
    .single();

  // If counterparty_type column doesn't exist in recipient_id schema, retry minimal insert
  if (createdRes.error && isMissingColumnError(createdRes.error)) {
    const minimalPayload: Record<string, unknown> = usesRecipientId
      ? {
          property_id: params.propertyId,
          buyer_id: params.buyerId,
          recipient_id: params.counterpartyId,
        }
      : {
          property_id: params.propertyId,
          buyer_id: params.buyerId,
          counterparty_id: params.counterpartyId,
        };
    createdRes = await client
      .from('conversations')
      .insert(minimalPayload)
      .select('*')
      .single();
  }

  if (createdRes.error) throw createdRes.error;

  const [hydrated] = await hydrateUserConversations([
    createdRes.data as Record<string, unknown>,
  ]);
  return hydrated;
}

export async function sendUserChatMessage(params: {
  conversationId: string;
  senderId: string;
  senderRole: 'buyer' | 'owner' | 'broker' | 'admin';
  body: string;
  locale: Locale;
}): Promise<
  | { blocked: true; reasons: string[]; message?: undefined }
  | { blocked: false; reasons: []; message: ChatMessage }
> {
  const client = requireClient();
  const session = await ensureActiveSession();
  const effectiveSenderId = session.user.id;

  const trimmed = params.body.trim();
  if (!trimmed) {
    throw new Error('لا يمكن إرسال رسالة فارغة.');
  }
  if (!params.conversationId) {
    throw new Error('لم يتم تحديد المحادثة بشكل صحيح (missing conversation_id).');
  }

  if (params.senderId && params.senderId !== effectiveSenderId) {
    console.warn('[chats] senderId differed from active auth.uid(), using auth.uid():', {
      paramSenderId: params.senderId,
      authUid: effectiveSenderId,
    });
  }

  const check =
    params.senderRole === 'admin'
      ? { isFlagged: false, reasons: [] as string[] }
      : inspectMessageAntiLeak(trimmed, params.locale);
  if (check.isFlagged) {
    return { blocked: true, reasons: check.reasons };
  }

  const candidatePayloads: Array<Record<string, unknown>> = [
    {
      conversation_id: params.conversationId,
      sender_id: effectiveSenderId,
      sender_role: params.senderRole,
      body: trimmed,
    },
    {
      conversation_id: params.conversationId,
      sender_id: effectiveSenderId,
      sender_role: params.senderRole,
      content: trimmed,
    },
    {
      conversation_id: params.conversationId,
      sender_id: effectiveSenderId,
      body: trimmed,
    },
    {
      conversation_id: params.conversationId,
      sender_id: effectiveSenderId,
      content: trimmed,
    },
    {
      conversation_id: params.conversationId,
      sender_id: effectiveSenderId,
      sender_role: params.senderRole,
      message: trimmed,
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
        return {
          blocked: false,
          reasons: [],
          message: normalizeMessageRow(data as Record<string, unknown>),
        };
      }
      // Fallback row shape if INSERT succeeded but SELECT-after-INSERT returned no row
      return {
        blocked: false,
        reasons: [],
        message: normalizeMessageRow({
          id: `local-${Date.now()}`,
          conversation_id: params.conversationId,
          sender_id: effectiveSenderId,
          sender_role: params.senderRole,
          body: trimmed,
          created_at: new Date().toISOString(),
        }),
      };
    }

    lastError = error;
    if (!isMissingColumnError(error)) {
      console.error('[chats] insert message failed:', {
        conversationId: params.conversationId,
        senderId: effectiveSenderId,
        senderRole: params.senderRole,
        error,
      });
      throw error;
    }
    console.warn(
      '[chats] column mismatch on messages insert, trying fallback:',
      error
    );
  }

  throw lastError ?? new Error('تعذّر إرسال الرسالة لعدم تطابق أعمدة جدول messages.');
}

export async function createSupportTicket(params: {
  userId: string;
  propertyId?: string | null;
  subject: string;
  message: string;
}): Promise<void> {
  const client = requireClient();
  await ensureActiveSession();
  const { error } = await client.from('support_tickets').insert({
    user_id: params.userId,
    property_id: params.propertyId ?? null,
    subject: params.subject.trim(),
    message: params.message.trim(),
  });
  if (error) throw error;
}

// ---------- UNREAD MESSAGES & REALTIME USER INBOX ----------
const CHAT_LAST_SEEN_PREFIX = 'arkan:chat_last_seen:';

export function loadChatLastSeenMap(userId: string): Record<string, string> {
  if (typeof window === 'undefined' || !userId) return {};
  try {
    const raw = window.localStorage.getItem(`${CHAT_LAST_SEEN_PREFIX}${userId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const result: Record<string, string> = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (typeof val === 'string' && val.trim()) {
        result[key] = val;
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function saveChatLastSeenMap(
  userId: string,
  map: Record<string, string>
): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.setItem(
      `${CHAT_LAST_SEEN_PREFIX}${userId}`,
      JSON.stringify(map)
    );
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Computes unread message counts per conversation using only SELECT access
 * (works with existing RLS policies — no UPDATE permission on messages needed).
 */
export async function fetchUnreadMessageCounts(
  userId: string,
  conversationIds: string[],
  lastSeenMap: Record<string, string>
): Promise<Record<string, number>> {
  if (!userId || conversationIds.length === 0) return {};
  const client = requireClient();

  const { data, error } = await client
    .from('messages')
    .select('conversation_id, sender_id, created_at')
    .in('conversation_id', conversationIds)
    .neq('sender_id', userId);

  if (error) {
    if (isNoRowsError(error)) return {};
    console.warn('[chats] unread counts query warning:', error);
    return {};
  }

  const counts: Record<string, number> = {};
  const rows = (data ?? []) as Array<{
    conversation_id?: unknown;
    sender_id?: unknown;
    created_at?: unknown;
  }>;

  for (const row of rows) {
    const convId =
      typeof row.conversation_id === 'string' ? row.conversation_id : '';
    if (!convId) continue;
    const msgTime =
      typeof row.created_at === 'string' ? Date.parse(row.created_at) : NaN;
    if (Number.isNaN(msgTime)) continue;
    const seenRaw = lastSeenMap[convId];
    const seenTime = seenRaw ? Date.parse(seenRaw) : 0;
    const safeSeenTime = Number.isNaN(seenTime) ? 0 : seenTime;

    if (msgTime > safeSeenTime) {
      counts[convId] = (counts[convId] ?? 0) + 1;
    }
  }

  return counts;
}

/**
 * Subscribes to incoming messages and conversation updates for the signed-in user.
 * Supabase RLS automatically restricts delivered events to authorized participants.
 */
export function subscribeUserChatRealtime(
  userId: string,
  callbacks: {
    onMessageInsert: (message: ChatMessage) => void;
    onConversationChange: () => void;
  }
): RealtimeChannel | null {
  if (!supabase || !userId) return null;

  return supabase
    .channel(`arkan-user-inbox-${userId}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'messages' },
      (payload) => {
        callbacks.onMessageInsert(
          normalizeMessageRow(payload.new as Record<string, unknown>)
        );
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'conversations' },
      () => callbacks.onConversationChange()
    )
    .subscribe();
}


