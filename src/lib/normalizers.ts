import { supabase } from './supabase';
import {
  normalizePaymentTerms,
  parseOfferTypeFromRaw,
  parseRentPeriodFromRaw,
} from './offerTerms';
import type {
  ChatMessage,
  ConversationRecord,
  ConversationStatus,
  NotificationRecord,
  NotificationType,
  PropertyImage,
  PropertyRecord,
} from '../types/database';

/**
 * Formats any thrown error (including Supabase PostgrestError / StorageError
 * plain objects which do NOT inherit from Error) into a clear, debuggable message.
 */
export function formatAppError(err: unknown, fallback: string): string {
  if (!err) return fallback;
  if (err instanceof Error) {
    return err.message.trim() || fallback;
  }
  if (typeof err === 'string') {
    return err.trim() || fallback;
  }
  if (typeof err === 'object') {
    const obj = err as {
      message?: unknown;
      code?: unknown;
      details?: unknown;
      hint?: unknown;
      error_description?: unknown;
    };
    const parts: string[] = [];
    if (typeof obj.message === 'string' && obj.message.trim()) {
      parts.push(obj.message.trim());
    } else if (
      typeof obj.error_description === 'string' &&
      obj.error_description.trim()
    ) {
      parts.push(obj.error_description.trim());
    }
    if (typeof obj.code === 'string' && obj.code.trim()) {
      parts.push(`[${obj.code.trim()}]`);
    }
    if (typeof obj.details === 'string' && obj.details.trim()) {
      parts.push(obj.details.trim());
    }
    if (typeof obj.hint === 'string' && obj.hint.trim()) {
      parts.push(`Hint: ${obj.hint.trim()}`);
    }
    if (parts.length > 0) {
      return parts.join(' — ');
    }
  }
  return fallback;
}

/**
 * Checks whether a PostgREST / Supabase error simply means "zero rows returned"
 * (e.g., PGRST116 on `.single()`).
 */
export function isNoRowsError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  return code === 'PGRST116';
}

/**
 * Checks whether a PostgREST / PostgreSQL error indicates a missing column
 * across schema variants (42703 / PGRST204).
 */
export function isMissingColumnError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  return code === '42703' || code === 'PGRST204';
}

export const ACCOUNT_DELETED_EVENT = 'darlink:account-deleted';

export function isNetworkFailureError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const msg =
    typeof (err as { message?: unknown }).message === 'string'
      ? (err as { message: string }).message.toLowerCase()
      : '';
  const name =
    typeof (err as { name?: unknown }).name === 'string'
      ? (err as { name: string }).name.toLowerCase()
      : '';
  return (
    name.includes('authretryablefetcherror') ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('timed out')
  );
}

/**
 * Detects Supabase Auth / Postgres FK errors indicating the currently cached
 * user or profile row was deleted on the server.
 */
export function isDeletedAccountError(err: unknown): boolean {
  if (!err || typeof err !== 'object' || isNetworkFailureError(err)) {
    return false;
  }
  const obj = err as {
    code?: unknown;
    status?: unknown;
    message?: unknown;
    details?: unknown;
  };
  const code = typeof obj.code === 'string' ? obj.code.toLowerCase() : '';
  const status = typeof obj.status === 'number' ? obj.status : 0;
  const msg = typeof obj.message === 'string' ? obj.message.toLowerCase() : '';
  const details =
    typeof obj.details === 'string' ? obj.details.toLowerCase() : '';

  if (
    code === 'user_not_found' ||
    code === 'session_not_found' ||
    msg.includes('user from sub claim in jwt does not exist') ||
    msg.includes('user_not_found') ||
    msg.includes('session_not_found') ||
    msg.includes('invalid claim: missing sub') ||
    (status === 403 && msg.includes('user')) ||
    (status === 401 && msg.includes('user'))
  ) {
    return true;
  }

  if (code === '23503') {
    return (
      msg.includes('profiles_id_fkey') ||
      msg.includes('properties_owner_id_fkey') ||
      msg.includes('user_private_details_user_id_fkey') ||
      msg.includes('conversations_buyer_id_fkey') ||
      msg.includes('messages_sender_id_fkey') ||
      msg.includes('support_tickets_user_id_fkey') ||
      details.includes('is not present in table "users"') ||
      details.includes('is not present in table "profiles"')
    );
  }

  return false;
}

export function notifyDeletedAccountDetected(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(ACCOUNT_DELETED_EVENT));
}

/**
 * Normalizes a property_images row from varying Supabase schemas so the UI
 * always receives a usable `public_url` even if the table only stores
 * `storage_path`, `image_url`, or `url`.
 */
export function normalizePropertyImage(raw: Record<string, unknown>): PropertyImage {
  const storagePath =
    (typeof raw.storage_path === 'string' && raw.storage_path) ||
    (typeof raw.path === 'string' && raw.path) ||
    '';

  let publicUrl =
    (typeof raw.public_url === 'string' && raw.public_url) ||
    (typeof raw.image_url === 'string' && raw.image_url) ||
    (typeof raw.url === 'string' && raw.url) ||
    '';

  if (!publicUrl && storagePath && supabase) {
    if (storagePath.startsWith('http://') || storagePath.startsWith('https://')) {
      publicUrl = storagePath;
    } else {
      const { data } = supabase.storage
        .from('property-images')
        .getPublicUrl(storagePath);
      publicUrl = data.publicUrl;
    }
  }

  return {
    id: String(raw.id ?? storagePath),
    property_id: String(raw.property_id ?? ''),
    storage_path: storagePath,
    public_url: publicUrl,
    sort_order:
      typeof raw.sort_order === 'number'
        ? raw.sort_order
        : typeof raw.display_order === 'number'
          ? raw.display_order
          : 0,
    is_cover: Boolean(raw.is_cover),
    is_flagged_for_review: Boolean(
      raw.is_flagged_for_review ?? raw.has_phone_warning
    ),
    created_at:
      typeof raw.created_at === 'string' ? raw.created_at : new Date().toISOString(),
  };
}

export function isDeedVerificationImage(img: Pick<PropertyImage, 'storage_path' | 'sort_order'>): boolean {
  return (
    img.storage_path.includes('/deeds/') ||
    img.sort_order >= 1000
  );
}

export function normalizePropertyRecord(raw: Record<string, unknown>): PropertyRecord {
  const rawImages = Array.isArray(raw.property_images)
    ? (raw.property_images as Record<string, unknown>[])
    : [];

  const allNormalized = rawImages
    .map(normalizePropertyImage)
    .sort((a, b) => a.sort_order - b.sort_order);

  const publicImages = allNormalized.filter((img) => !isDeedVerificationImage(img));
  const deedImages = allNormalized.filter((img) => isDeedVerificationImage(img));

  const title = typeof raw.title === 'string' ? raw.title : '';
  const description = typeof raw.description === 'string' ? raw.description : null;
  const offerType = parseOfferTypeFromRaw(raw.offer_type, title, description);
  const rentPeriod =
    offerType === 'rent'
      ? parseRentPeriodFromRaw(raw.rent_period, description)
      : undefined;

  const rawStatus =
    typeof raw.status === 'string' ? raw.status.trim().toLowerCase() : '';
  const status: PropertyRecord['status'] =
    rawStatus === 'approved'
      ? 'approved'
      : rawStatus === 'rejected'
        ? 'rejected'
        : 'pending_review';

  return {
    ...(raw as unknown as PropertyRecord),
    status,
    offer_type: offerType,
    payment_terms: normalizePaymentTerms(raw.payment_terms),
    ...(rentPeriod ? { rent_period: rentPeriod } : {}),
    property_images: publicImages,
    deed_images: deedImages,
  };
}

export function getConversationTimestamp(row: Record<string, unknown>): string {
  return (
    (typeof row.last_message_at === 'string' && row.last_message_at) ||
    (typeof row.updated_at === 'string' && row.updated_at) ||
    (typeof row.created_at === 'string' && row.created_at) ||
    new Date().toISOString()
  );
}

/**
 * Extracts the counterparty/recipient user ID across schemas that use either
 * `recipient_id` or `counterparty_id`.
 */
export function getConversationRecipientId(row: Record<string, unknown>): string {
  if (typeof row.recipient_id === 'string' && row.recipient_id.length > 0) {
    return row.recipient_id;
  }
  if (typeof row.counterparty_id === 'string' && row.counterparty_id.length > 0) {
    return row.counterparty_id;
  }
  return '';
}

export function normalizeConversationRow(
  row: Record<string, unknown>
): ConversationRecord {
  const rawStatus = row.status;
  const status: ConversationStatus =
    rawStatus === 'closed_by_admin' || rawStatus === 'closed'
      ? 'closed_by_admin'
      : 'active';

  const rawType = row.counterparty_type ?? row.recipient_role;
  const counterpartyType: 'broker' | 'owner' =
    rawType === 'broker' ? 'broker' : 'owner';

  return {
    ...(row as unknown as ConversationRecord),
    property_id: typeof row.property_id === 'string' ? row.property_id : '',
    buyer_id: typeof row.buyer_id === 'string' ? row.buyer_id : '',
    counterparty_id: getConversationRecipientId(row),
    counterparty_type: counterpartyType,
    status,
    admin_joined: Boolean(row.admin_joined),
    joined_admin_id:
      typeof row.joined_admin_id === 'string' ? row.joined_admin_id : null,
    has_violation: Boolean(row.has_violation),
    last_message_at: getConversationTimestamp(row),
    created_at:
      typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
  };
}

/**
 * Normalizes a chat message row across schemas that use `body`, `content`, or `message`.
 */
export function normalizeMessageRow(row: Record<string, unknown>): ChatMessage {
  const text =
    (typeof row.body === 'string' && row.body) ||
    (typeof row.content === 'string' && row.content) ||
    (typeof row.message === 'string' && row.message) ||
    '';

  const rawRole = row.sender_role;
  const senderRole: ChatMessage['sender_role'] =
    rawRole === 'buyer' ||
    rawRole === 'owner' ||
    rawRole === 'broker' ||
    rawRole === 'admin' ||
    rawRole === 'system'
      ? rawRole
      : 'buyer';

  return {
    ...(row as unknown as ChatMessage),
    id: String(row.id ?? ''),
    conversation_id:
      typeof row.conversation_id === 'string' ? row.conversation_id : '',
    sender_id: typeof row.sender_id === 'string' ? row.sender_id : '',
    sender_role: senderRole,
    body: text,
    is_flagged: Boolean(row.is_flagged),
    is_blocked: Boolean(row.is_blocked),
    flag_reason:
      typeof row.flag_reason === 'string' ? row.flag_reason : null,
    created_at:
      typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
  };
}

const NOTIFICATION_TYPE_TO_ENTITY_TYPE: Record<
  NotificationType,
  NotificationRecord['entity_type']
> = {
  new_signup: 'profile',
  property_pending: 'property',
  chat_violation: 'conversation',
  system: null,
};

/**
 * Normalizes a notification row from the original Supabase `notifications` schema
 * (id, recipient_id, for_admins_only, type, title, body, reference_id, is_read, created_at)
 * into a UI-ready NotificationRecord.
 */
export function normalizeNotificationRecord(
  raw: Record<string, unknown>
): NotificationRecord {
  const rawType = typeof raw.type === 'string' ? raw.type : 'system';
  const type: NotificationType =
    rawType === 'new_signup' ||
    rawType === 'property_pending' ||
    rawType === 'chat_violation'
      ? rawType
      : 'system';

  const body =
    (typeof raw.body === 'string' && raw.body) ||
    (typeof raw.message === 'string' && raw.message) ||
    '';

  const referenceId =
    (typeof raw.reference_id === 'string' && raw.reference_id) ||
    (typeof raw.entity_id === 'string' && raw.entity_id) ||
    null;

  const rawEntityType = raw.entity_type;
  const entityType: NotificationRecord['entity_type'] =
    rawEntityType === 'profile' ||
    rawEntityType === 'property' ||
    rawEntityType === 'conversation'
      ? rawEntityType
      : NOTIFICATION_TYPE_TO_ENTITY_TYPE[type];

  return {
    id: String(raw.id ?? ''),
    recipient_id:
      typeof raw.recipient_id === 'string' ? raw.recipient_id : null,
    for_admins_only:
      typeof raw.for_admins_only === 'boolean' ? raw.for_admins_only : true,
    type,
    title: typeof raw.title === 'string' ? raw.title : '',
    body,
    message: body,
    reference_id: referenceId,
    entity_type: entityType,
    entity_id: referenceId,
    is_read: Boolean(raw.is_read),
    created_at:
      typeof raw.created_at === 'string'
        ? raw.created_at
        : new Date().toISOString(),
  };
}
