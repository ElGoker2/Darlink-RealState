import type { RealtimeChannel } from '@supabase/supabase-js';
import { ensureActiveSession, supabase } from '../lib/supabase';
import { inspectMessageAntiLeak } from '../lib/antiLeak';
import {
  getConversationRecipientId,
  isDeletedAccountError,
  isMissingColumnError,
  isNoRowsError,
  normalizeConversationRow,
  normalizeMessageRow,
  normalizePropertyRecord,
  notifyDeletedAccountDetected,
} from '../lib/normalizers';
import {
  composeListingDescription,
  type PropertyOfferType,
  type RentPeriod,
} from '../lib/offerTerms';
import {
  clearLocalRoleOverride,
  isRlsPolicyError,
} from '../lib/roleFallback';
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

function throwCheckingDeletedAccount(err: unknown): never {
  if (isDeletedAccountError(err)) {
    notifyDeletedAccountDetected();
  }
  throw err;
}

export const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;

export function validatePropertyMediaFiles(
  files: File[],
  locale: Locale = 'ar',
  isDeed = false
): string | null {
  for (const file of files) {
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      return locale === 'ar'
        ? isDeed
          ? `صيغة مستند الملكية غير مدعومة (${file.name}). الصيغ المتاحة للتخزين حالياً: JPG, PNG, WebP.`
          : `صيغة الصورة غير مدعومة: ${file.name}`
        : isDeed
          ? `Unsupported deed file format (${file.name}). Please upload a clear JPG, PNG, or WebP scan.`
          : `Unsupported image format: ${file.name}`;
    }
    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      return locale === 'ar'
        ? `حجم الملف يتجاوز 5 ميجابايت: ${file.name}`
        : `File exceeds 5 MB limit: ${file.name}`;
    }
  }
  return null;
}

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
  _userId: string,
  role: 'buyer' | 'seller'
): Promise<void> {
  const client = requireClient();
  const safeRole: 'buyer' | 'seller' = role === 'seller' ? 'seller' : 'buyer';
  const session = await ensureActiveSession();
  const effectiveUserId = session.user.id;

  const { data, error } = await client
    .from('profiles')
    .update({ role: safeRole })
    .eq('id', effectiveUserId)
    .select('id, role')
    .maybeSingle();

  if (!error) {
    if (!data) {
      throw new Error(
        'لم يتم تحديث نوع الحساب في قاعدة البيانات (تحقق من صلاحيات التعديل / RLS على جدول profiles).'
      );
    }
    clearLocalRoleOverride(effectiveUserId);
    void client.auth
      .updateUser({
        data: { role: safeRole, darlink_role_override: null },
      })
      .catch(() => undefined);
    return;
  }

  if (!isRlsPolicyError(error)) {
    throw error;
  }

  // Fallback: invoke SECURITY DEFINER RPC if deployed in Supabase
  const { error: rpcError } = await client.rpc('switch_my_account_role', {
    target_role: safeRole,
  });

  if (!rpcError) {
    clearLocalRoleOverride(effectiveUserId);
    void client.auth
      .updateUser({
        data: { role: safeRole, darlink_role_override: null },
      })
      .catch(() => undefined);
    return;
  }

  console.error(
    '[profile] role update denied by RLS and switch_my_account_role RPC failed. Run supabase/004_fix_grants.sql:',
    error,
    rpcError
  );
  throw new Error(
    'تعذّر حفظ نوع الحساب في قاعدة البيانات (42501). يرجى تشغيل ملف supabase/004_fix_grants.sql في Supabase SQL Editor.'
  );
}

export async function updateMyFullName(
  _userId: string,
  fullName: string
): Promise<void> {
  const client = requireClient();
  const session = await ensureActiveSession();
  const effectiveUserId = session.user.id;
  const { data, error } = await client
    .from('profiles')
    .update({ full_name: fullName.trim() })
    .eq('id', effectiveUserId)
    .select('id')
    .maybeSingle();
  if (error) throwCheckingDeletedAccount(error);
  if (!data) {
    throw new Error(
      'لم يتم تحديث الاسم في قاعدة البيانات (تحقق من صلاحيات التعديل / RLS على جدول profiles).'
    );
  }
}

export async function uploadAvatarAndSaveProfile(
  _userId: string,
  file: File
): Promise<string> {
  const client = requireClient();
  const session = await ensureActiveSession();
  const effectiveUserId = session.user.id;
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
  const path = `avatars/${effectiveUserId}/avatar_${Date.now()}.${ext}`;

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
  const { data, error: updateError } = await client
    .from('profiles')
    .update({ avatar_url: avatarUrl })
    .eq('id', effectiveUserId)
    .select('id')
    .maybeSingle();
  if (updateError) throw updateError;
  if (!data) {
    throw new Error(
      'تم رفع الصورة لكن تعذّر حفظها في ملفك الشخصي (تحقق من سياسة RLS على جدول profiles).'
    );
  }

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
  const session = await ensureActiveSession();
  const effectiveUserId = session.user.id;
  const trimmedName = params.fullName?.trim();

  let res = await client
    .from('user_private_details')
    .upsert(
      {
        user_id: effectiveUserId,
        ...(trimmedName ? { full_name: trimmedName } : {}),
        national_id: params.nationalId.trim(),
        phone: params.phone.trim(),
      },
      { onConflict: 'user_id' }
    )
    .select('user_id')
    .maybeSingle();

  if (res.error && isMissingColumnError(res.error)) {
    res = await client
      .from('user_private_details')
      .upsert(
        {
          user_id: effectiveUserId,
          national_id: params.nationalId.trim(),
          phone: params.phone.trim(),
        },
        { onConflict: 'user_id' }
      )
      .select('user_id')
      .maybeSingle();
  }

  if (res.error) throwCheckingDeletedAccount(res.error);
  if (!res.data) {
    throw new Error(
      'لم يتم حفظ البيانات الخاصة في قاعدة البيانات (تحقق من سياسات RLS على user_private_details).'
    );
  }

  if (trimmedName) {
    const { error: nameError } = await client
      .from('profiles')
      .update({ full_name: trimmedName })
      .eq('id', effectiveUserId);
    if (nameError) {
      console.error('[profiles] sync full_name failed', nameError);
    }
  }
}

export interface BuyerPropertyFilters {
  city?: string;
  orientation?: Orientation | '';
  propertyType?: PropertyType | '';
  paymentTerms?: PaymentTerms | '';
  minPrice?: number;
  maxPrice?: number;
  minRooms?: number;
}

export async function fetchApprovedProperties(
  filters: BuyerPropertyFilters = {}
): Promise<PropertyRecord[]> {
  const client = requireClient();

  const buildQuery = (includeVerified: boolean) => {
    const verifiedCol = includeVerified ? ', is_verified' : '';
    let query = client
      .from('properties')
      .select(
        `
        *,
        owner:profiles!properties_owner_id_fkey(id, full_name, role, avatar_url${verifiedCol}),
        broker:profiles!properties_broker_id_fkey(id, full_name, role, avatar_url${verifiedCol}),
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
    if (filters.paymentTerms) {
      if (filters.paymentTerms === 'cash_or_installments') {
        query = query.in('payment_terms', ['cash_or_installments', 'mortgage']);
      } else {
        query = query.eq('payment_terms', filters.paymentTerms);
      }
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

    return query.order('created_at', { ascending: false });
  };

  let res = await buildQuery(true);
  if (
    res.error &&
    (isMissingColumnError(res.error) || res.error.code === '42501')
  ) {
    console.warn(
      '[buyer] fetchApprovedProperties could not read profiles.is_verified; retrying without it. Run supabase/004_fix_grants.sql:',
      res.error
    );
    res = await buildQuery(false);
  }

  if (res.error) throw res.error;
  return ((res.data ?? []) as Record<string, unknown>[]).map(normalizePropertyRecord);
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
  offerType: PropertyOfferType;
  rentPeriod?: RentPeriod;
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
  deedFiles?: File[];
  flaggedFileIndexes?: Set<number>;
  locale?: Locale;
}): Promise<string> {
  const client = requireClient();
  const session = await ensureActiveSession();
  const effectiveOwnerId = session.user.id;

  const effectiveLocale = params.locale ?? 'ar';
  const effectiveDeedFiles =
    params.offerType === 'rent' ? [] : (params.deedFiles ?? []);

  const photoValidationError = validatePropertyMediaFiles(
    params.files,
    effectiveLocale,
    false
  );
  if (photoValidationError) {
    throw new Error(photoValidationError);
  }

  const deedValidationError = validatePropertyMediaFiles(
    effectiveDeedFiles,
    effectiveLocale,
    true
  );
  if (deedValidationError) {
    throw new Error(deedValidationError);
  }

  const composedDescription = composeListingDescription({
    description: params.description.trim(),
    offerType: params.offerType,
    rentPeriod: params.rentPeriod,
    locale: effectiveLocale,
  });

  const basePayload: Record<string, unknown> = {
    owner_id: effectiveOwnerId,
    title: params.title.trim(),
    description: composedDescription,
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
  };

  const payloadCandidates: Array<Record<string, unknown>> = [
    {
      ...basePayload,
      offer_type: params.offerType,
      ...(params.offerType === 'rent'
        ? { rent_period: params.rentPeriod ?? 'monthly' }
        : {}),
    },
    {
      ...basePayload,
      offer_type: params.offerType,
    },
    basePayload,
  ];

  let inserted: { id: string } | null = null;
  let lastInsertError: unknown = null;
  for (const candidate of payloadCandidates) {
    const { data, error } = await client
      .from('properties')
      .insert(candidate)
      .select('id')
      .single();
    if (!error && data) {
      inserted = data as { id: string };
      break;
    }
    lastInsertError = error;
    if (!isMissingColumnError(error)) {
      throwCheckingDeletedAccount(error);
    }
  }

  if (!inserted) {
    throw lastInsertError ?? new Error('تعذّر حفظ العقار.');
  }
  const propertyId = inserted.id;

  const uploadAndInsertPropertyImage = async (opts: {
    file: File;
    storagePath: string;
    sortOrder: number;
    isCover: boolean;
    flagged: boolean;
  }) => {
    const { error: uploadError } = await client.storage
      .from('property-images')
      .upload(opts.storagePath, opts.file, {
        contentType: opts.file.type,
        upsert: false,
      });
    if (uploadError) throw uploadError;

    const { data: publicData } = client.storage
      .from('property-images')
      .getPublicUrl(opts.storagePath);

    const imageCandidates: Array<Record<string, unknown>> = [
      {
        property_id: propertyId,
        storage_path: opts.storagePath,
        public_url: publicData.publicUrl,
        sort_order: opts.sortOrder,
        is_cover: opts.isCover,
        is_flagged_for_review: opts.flagged,
      },
      {
        property_id: propertyId,
        storage_path: opts.storagePath,
        image_url: publicData.publicUrl,
        display_order: opts.sortOrder,
        has_phone_warning: opts.flagged,
        admin_verified_clean: false,
      },
      {
        property_id: propertyId,
        storage_path: opts.storagePath,
        image_url: publicData.publicUrl,
        sort_order: opts.sortOrder,
        is_cover: opts.isCover,
      },
      {
        property_id: propertyId,
        storage_path: opts.storagePath,
        sort_order: opts.sortOrder,
        is_cover: opts.isCover,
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
  };

  try {
    for (let i = 0; i < params.files.length; i += 1) {
      const file = params.files[i];
      const ext =
        file.type === 'image/png'
          ? 'png'
          : file.type === 'image/webp'
            ? 'webp'
            : 'jpg';
      const path = `${effectiveOwnerId}/${propertyId}/${Date.now()}_${i}.${ext}`;
      await uploadAndInsertPropertyImage({
        file,
        storagePath: path,
        sortOrder: i,
        isCover: i === 0,
        flagged: params.flaggedFileIndexes?.has(i) ?? false,
      });
    }

    for (let i = 0; i < effectiveDeedFiles.length; i += 1) {
      const doc = effectiveDeedFiles[i];
      const ext =
        doc.type === 'image/png'
          ? 'png'
          : doc.type === 'image/webp'
            ? 'webp'
            : 'jpg';
      const path = `${effectiveOwnerId}/${propertyId}/deeds/deed_${Date.now()}_${i}.${ext}`;
      await uploadAndInsertPropertyImage({
        file: doc,
        storagePath: path,
        sortOrder: 1000 + i,
        isCover: false,
        flagged: false,
      });
    }
  } catch (mediaErr) {
    await client.from('properties').delete().eq('id', propertyId).then(
      () => undefined,
      () => undefined
    );
    throwCheckingDeletedAccount(mediaErr);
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

  const fetchHydrationProfiles = async (): Promise<{
    data: Array<{ id: string; full_name: string; role: 'buyer' | 'seller' | 'broker' | 'admin'; is_banned: boolean; is_verified?: boolean }> | null;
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
        '[chats] profiles.is_verified unavailable during hydration; retrying without it:',
        primaryRes.error
      );
      const fallbackRes = await client
        .from('profiles')
        .select('id, full_name, role, is_banned')
        .in('id', profileIds);
      return {
        data: (fallbackRes.data ?? null) as Array<{ id: string; full_name: string; role: 'buyer' | 'seller' | 'broker' | 'admin'; is_banned: boolean; is_verified?: boolean }> | null,
        error: fallbackRes.error,
      };
    }
    return {
      data: (primaryRes.data ?? null) as Array<{ id: string; full_name: string; role: 'buyer' | 'seller' | 'broker' | 'admin'; is_banned: boolean; is_verified?: boolean }> | null,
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
    console.warn('[chats] properties hydration warning:', propsRes.error);
  }
  if (profsRes.error) {
    console.warn('[chats] profiles hydration warning:', profsRes.error);
  }

  const propMap = new Map(
    ((propsRes.data ?? []) as Array<{ id: string; title: string; city: string; district: string; owner_id?: string }>).map(
      (p) => [p.id, p]
    )
  );
  const profMap = new Map(
    ((profsRes.data ?? []) as Array<{ id: string; full_name: string; role: 'buyer' | 'seller' | 'broker' | 'admin'; is_banned: boolean; is_verified?: boolean }>).map(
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
  if (!userId) return [];
  const client = requireClient();

  // Primary query matches live Supabase schema: buyer_id = auth.uid() or recipient_id = auth.uid()
  let res = await client
    .from('conversations')
    .select('*')
    .or(`buyer_id.eq.${userId},recipient_id.eq.${userId}`)
    .order('last_message_at', { ascending: false });

  // Fallback for schemas using counterparty_id instead of recipient_id
  if (res.error && isMissingColumnError(res.error)) {
    console.warn(
      '[chats] conversations.recipient_id missing, retrying with counterparty_id:',
      res.error
    );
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

/**
- Strictly resolves an Admin/Mediator recipient ID for isolated mediation threads:
- - Buyer/Seeker <-> Admin (Mediator)
- - Property Owner <-> Admin (Mediator)
- Never routes a buyer directly to the property owner.
 */
export async function resolveMediatorRecipientId(params: {
  currentUserId: string;
  propertyBrokerId?: string | null;
  propertyOwnerId?: string | null;
}): Promise<string | null> {
  // 1. Assigned mediator if distinct from both the current user and (for buyers) the property owner
  if (
    params.propertyBrokerId &&
    params.propertyBrokerId !== params.currentUserId &&
    (params.propertyOwnerId === params.currentUserId ||
      params.propertyBrokerId !== params.propertyOwnerId)
  ) {
    return params.propertyBrokerId;
  }

  const client = requireClient();
  await ensureActiveSession();

  // 2. Active platform Admin account (strictly isolated mediator channel)
  const adminRes = await client
    .from('profiles')
    .select('id')
    .eq('role', 'admin')
    .eq('is_banned', false)
    .neq('id', params.currentUserId)
    .limit(1)
    .maybeSingle();

  if (
    !adminRes.error &&
    adminRes.data &&
    typeof adminRes.data.id === 'string'
  ) {
    return adminRes.data.id;
  }

  // 3. Active platform Mediator profile (never the property owner for buyers)
  let mediatorQuery = client
    .from('profiles')
    .select('id')
    .eq('role', 'broker')
    .eq('is_banned', false)
    .neq('id', params.currentUserId);

  if (params.propertyOwnerId && params.propertyOwnerId !== params.currentUserId) {
    mediatorQuery = mediatorQuery.neq('id', params.propertyOwnerId);
  }

  const brokerRes = await mediatorQuery.limit(1).maybeSingle();

  if (!brokerRes.error && brokerRes.data && typeof brokerRes.data.id === 'string') {
    return brokerRes.data.id;
  }

  return null;
}

export async function startOrGetConversation(params: {
  buyerId: string;
  propertyId: string;
  counterpartyId: string;
  counterpartyType: 'broker' | 'owner';
}): Promise<ConversationRecord> {
  const client = requireClient();
  const session = await ensureActiveSession();
  const effectiveBuyerId = session.user.id;
  if (effectiveBuyerId === params.counterpartyId) {
    throw new Error('لا يمكنك بدء محادثة مع نفسك.');
  }

  // Primary query matches live Supabase schema (recipient_id), fallback to counterparty_id
  let existingRes = await client
    .from('conversations')
    .select('*')
    .eq('property_id', params.propertyId)
    .eq('buyer_id', effectiveBuyerId)
    .eq('recipient_id', params.counterpartyId)
    .maybeSingle();

  let usesRecipientId = true;

  if (existingRes.error && isMissingColumnError(existingRes.error)) {
    usesRecipientId = false;
    console.warn(
      '[chats] conversations.recipient_id missing, retrying lookup with counterparty_id:',
      existingRes.error
    );
    existingRes = await client
      .from('conversations')
      .select('*')
      .eq('property_id', params.propertyId)
      .eq('buyer_id', effectiveBuyerId)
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
        buyer_id: effectiveBuyerId,
        recipient_id: params.counterpartyId,
        counterparty_type: params.counterpartyType,
      }
    : {
        property_id: params.propertyId,
        buyer_id: effectiveBuyerId,
        counterparty_id: params.counterpartyId,
        counterparty_type: params.counterpartyType,
      };

  let createdRes = await client
    .from('conversations')
    .insert(payload)
    .select('*')
    .single();

  if (createdRes.error && isMissingColumnError(createdRes.error)) {
    const minimalPayload: Record<string, unknown> = usesRecipientId
      ? {
          property_id: params.propertyId,
          buyer_id: effectiveBuyerId,
          recipient_id: params.counterpartyId,
        }
      : {
          property_id: params.propertyId,
          buyer_id: effectiveBuyerId,
          counterparty_id: params.counterpartyId,
        };
    createdRes = await client
      .from('conversations')
      .insert(minimalPayload)
      .select('*')
      .single();
  }

  if (createdRes.error) throwCheckingDeletedAccount(createdRes.error);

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
  | { blocked: true; reasons: string[]; message?: ChatMessage }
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

  const flagMetadata: Record<string, unknown> = check.isFlagged
    ? {
        is_flagged: true,
        is_blocked: true,
        flag_reason: check.reasons[0] ?? 'Policy violation detected',
      }
    : {};

  // Primary payload uses live Supabase `messages.content` column directly;
  // narrower `content` and legacy `body`/`message` payloads remain as safe fallbacks.
  const candidatePayloads: Array<Record<string, unknown>> = [
    {
      conversation_id: params.conversationId,
      sender_id: effectiveSenderId,
      sender_role: params.senderRole,
      content: trimmed,
      ...flagMetadata,
    },
    ...(check.isFlagged
      ? [
          {
            conversation_id: params.conversationId,
            sender_id: effectiveSenderId,
            sender_role: params.senderRole,
            content: trimmed,
            is_flagged: true,
          },
          {
            conversation_id: params.conversationId,
            sender_id: effectiveSenderId,
            sender_role: params.senderRole,
            content: trimmed,
          },
        ]
      : []),
    {
      conversation_id: params.conversationId,
      sender_id: effectiveSenderId,
      content: trimmed,
      ...flagMetadata,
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
      body: trimmed,
      ...flagMetadata,
    },
    ...(check.isFlagged
      ? [
          {
            conversation_id: params.conversationId,
            sender_id: effectiveSenderId,
            sender_role: params.senderRole,
            body: trimmed,
            is_flagged: true,
          },
          {
            conversation_id: params.conversationId,
            sender_id: effectiveSenderId,
            sender_role: params.senderRole,
            body: trimmed,
          },
        ]
      : []),
    {
      conversation_id: params.conversationId,
      sender_id: effectiveSenderId,
      body: trimmed,
      ...flagMetadata,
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
      if (!data) {
        console.warn(
          '[chats] message INSERT succeeded without returning row (check SELECT RLS policy on messages).',
          { conversationId: params.conversationId, effectiveSenderId }
        );
      }
      const normalized = data
        ? normalizeMessageRow(data as Record<string, unknown>)
        : normalizeMessageRow({
            id: `local-${Date.now()}`,
            conversation_id: params.conversationId,
            sender_id: effectiveSenderId,
            sender_role: params.senderRole,
            body: trimmed,
            ...flagMetadata,
            created_at: new Date().toISOString(),
          });

      if (check.isFlagged || normalized.is_blocked || normalized.is_flagged) {
        return {
          blocked: true,
          reasons:
            check.reasons.length > 0
              ? check.reasons
              : [normalized.flag_reason || 'Policy violation detected'],
          message: {
            ...normalized,
            is_flagged: true,
            is_blocked: true,
            flag_reason:
              normalized.flag_reason ??
              check.reasons[0] ??
              'Policy violation detected',
          },
        };
      }

      return {
        blocked: false,
        reasons: [],
        message: normalized,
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
      if (isDeletedAccountError(error)) {
        throwCheckingDeletedAccount(error);
      }
      if (check.isFlagged) {
        // Still block client delivery even if logging insert rejected by RLS/trigger
        return { blocked: true, reasons: check.reasons };
      }
      throw error;
    }
    console.warn(
      '[chats] column mismatch on messages insert, trying fallback:',
      error
    );
  }

  if (check.isFlagged) {
    return { blocked: true, reasons: check.reasons };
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
  const session = await ensureActiveSession();
  const effectiveUserId = session.user.id;
  const { data, error } = await client
    .from('support_tickets')
    .insert({
      user_id: effectiveUserId,
      property_id: params.propertyId ?? null,
      subject: params.subject.trim(),
      message: params.message.trim(),
    })
    .select('id')
    .maybeSingle();
  if (error) throwCheckingDeletedAccount(error);
  if (!data) {
    throw new Error(
      'لم يتم حفظ تذكرة الدعم في قاعدة البيانات (تحقق من صلاحيات الإدخال / RLS على support_tickets).'
    );
  }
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
- Computes unread message counts per conversation using only SELECT access
- (works with existing RLS policies — no UPDATE permission on messages needed).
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
- Subscribes to incoming messages and conversation updates for the signed-in user.
- Supabase RLS automatically restricts delivered events to authorized participants.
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
