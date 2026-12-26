-- =====================================================================
-- Arkan Real Estate Platform — RLS Policies, Functions & Triggers
-- File: supabase/002_rls_and_triggers.sql
-- Run second in Supabase SQL Editor
-- =====================================================================

-- Helper functions (SECURITY DEFINER avoids recursive RLS checks)
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
      and is_banned = false
  );
$$;

create or replace function public.is_banned()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select is_banned
    from public.profiles
    where id = auth.uid()
  ), false);
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_private_details_updated_at on public.user_private_details;
create trigger trg_private_details_updated_at
  before update on public.user_private_details
  for each row execute function public.set_updated_at();

drop trigger if exists trg_properties_updated_at on public.properties;
create trigger trg_properties_updated_at
  before update on public.properties
  for each row execute function public.set_updated_at();

-- Auto-create profile & notify admin on new auth.users signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  requested_role text;
  user_full_name text;
begin
  requested_role := coalesce(new.raw_user_meta_data ->> 'role', 'buyer');
  -- Prevent self-registration as admin or broker via signup metadata
  if requested_role not in ('buyer', 'seller') then
    requested_role := 'buyer';
  end if;

  user_full_name := coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1), 'مستخدم جديد');

  insert into public.profiles (id, full_name, email, role)
  values (new.id, user_full_name, new.email, requested_role)
  on conflict (id) do nothing;

  insert into public.notifications (recipient_id, for_admins_only, type, title, body, reference_id)
  values (
    null,
    true,
    'new_signup',
    'تسجيل مستخدم جديد',
    format('انضم %s (%s) إلى المنصة.', user_full_name, coalesce(new.email, 'بدون بريد')),
    new.id
  );

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Prevent non-admin users from escalating to broker/admin or modifying ban flags.
-- Regular users may choose strictly between 'buyer' and 'seller' during onboarding.
create or replace function public.guard_profile_privilege_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    new.is_verified := old.is_verified;
    new.is_banned := old.is_banned;
    new.ban_reason := old.ban_reason;
    if new.role not in ('buyer', 'seller') or old.role in ('admin', 'broker') then
      new.role := old.role;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_profile_privileges on public.profiles;
create trigger trg_guard_profile_privileges
  before update on public.profiles
  for each row execute function public.guard_profile_privilege_columns();

create or replace function public.switch_my_account_role(target_role text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  current_uid uuid := auth.uid();
  existing_role text;
  existing_banned boolean;
begin
  if current_uid is null then
    raise exception 'Authentication required';
  end if;
  if target_role not in ('buyer', 'seller') then
    raise exception 'Invalid self-service role';
  end if;

  select role, is_banned
    into existing_role, existing_banned
    from public.profiles
    where id = current_uid;

  if not found then
    raise exception 'Profile not found';
  end if;
  if coalesce(existing_banned, false) then
    raise exception 'Banned accounts cannot change role';
  end if;
  if existing_role in ('admin', 'broker') then
    return existing_role;
  end if;

  update public.profiles
    set role = target_role
    where id = current_uid;

  return target_role;
end;
$$;

-- Guard property status updates: owners always insert pending_review
create or replace function public.guard_property_workflow()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' and not public.is_admin() then
    new.status := 'pending_review';
    new.rejection_reason := null;
    new.reviewed_by := null;
    new.reviewed_at := null;
    new.images_checked_no_phone := false;
  elsif tg_op = 'UPDATE' and not public.is_admin() then
    new.status := old.status;
    new.rejection_reason := old.rejection_reason;
    new.reviewed_by := old.reviewed_by;
    new.reviewed_at := old.reviewed_at;
    new.images_checked_no_phone := old.images_checked_no_phone;
    new.broker_id := old.broker_id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_property_workflow on public.properties;
create trigger trg_guard_property_workflow
  before insert or update on public.properties
  for each row execute function public.guard_property_workflow();

-- Ensure deleting a property or user profile cleanly removes dependent rows without FK errors or orphans
create or replace function public.cleanup_deleted_property_dependents()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if to_regclass('public.support_tickets') is not null then
    update public.support_tickets
      set property_id = null
      where property_id = old.id;
  end if;

  if to_regclass('public.messages') is not null and to_regclass('public.conversations') is not null then
    delete from public.messages
      where conversation_id in (
        select id from public.conversations where property_id = old.id
      );
    delete from public.conversations where property_id = old.id;
  end if;

  if to_regclass('public.property_images') is not null then
    delete from public.property_images where property_id = old.id;
  end if;

  if to_regclass('public.notifications') is not null then
    delete from public.notifications
      where reference_id = old.id;
  end if;

  return old;
end;
$$;

drop trigger if exists trg_cleanup_deleted_property_dependents on public.properties;
create trigger trg_cleanup_deleted_property_dependents
  before delete on public.properties
  for each row execute function public.cleanup_deleted_property_dependents();

create or replace function public.cleanup_deleted_profile_dependents()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  has_buyer_id boolean := false;
  has_recipient_id boolean := false;
  has_joined_admin_id boolean := false;
  has_broker_id boolean := false;
  has_reviewed_by boolean := false;
  conv_where text := '';
begin
  if to_regclass('public.conversations') is not null then
    select exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'conversations' and column_name = 'buyer_id'
    ) into has_buyer_id;

    select exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'conversations' and column_name = 'recipient_id'
    ) into has_recipient_id;

    select exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'conversations' and column_name = 'joined_admin_id'
    ) into has_joined_admin_id;

    if has_buyer_id then
      conv_where := 'buyer_id = $1';
    end if;
    if has_recipient_id then
      conv_where := case when conv_where <> '' then conv_where || ' or ' else '' end || 'recipient_id = $1';
    end if;
  end if;

  if to_regclass('public.messages') is not null then
    delete from public.messages where sender_id = old.id;
    if conv_where <> '' then
      execute format(
        'delete from public.messages where conversation_id in (select id from public.conversations where %s)',
        conv_where
      ) using old.id;
    end if;
  end if;

  if to_regclass('public.conversations') is not null then
    if has_joined_admin_id then
      execute 'update public.conversations set joined_admin_id = null where joined_admin_id = $1' using old.id;
    end if;
    if conv_where <> '' then
      execute format('delete from public.conversations where %s', conv_where) using old.id;
    end if;
  end if;

  if to_regclass('public.support_tickets') is not null then
    delete from public.support_tickets where user_id = old.id;
  end if;

  if to_regclass('public.properties') is not null then
    select exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'properties' and column_name = 'broker_id'
    ) into has_broker_id;

    select exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'properties' and column_name = 'reviewed_by'
    ) into has_reviewed_by;

    if has_broker_id then
      execute 'update public.properties set broker_id = null where broker_id = $1' using old.id;
    end if;
    if has_reviewed_by then
      execute 'update public.properties set reviewed_by = null where reviewed_by = $1' using old.id;
    end if;
    delete from public.properties where owner_id = old.id;
  end if;

  if to_regclass('public.user_private_details') is not null then
    delete from public.user_private_details where user_id = old.id;
  end if;

  if to_regclass('public.notifications') is not null then
    delete from public.notifications
      where recipient_id = old.id or reference_id = old.id;
  end if;

  return old;
end;
$$;

drop trigger if exists trg_cleanup_deleted_profile_dependents on public.profiles;
create trigger trg_cleanup_deleted_profile_dependents
  before delete on public.profiles
  for each row execute function public.cleanup_deleted_profile_dependents();

-- Notify admin when a new or updated property enters pending_review
create or replace function public.notify_property_pending()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'pending_review' and (tg_op = 'INSERT' or old.status is distinct from 'pending_review') then
    insert into public.notifications (recipient_id, for_admins_only, type, title, body, reference_id)
    values (
      null,
      true,
      'property_pending',
      'عقار بانتظار المراجعة',
      format('تم إرسال عقار للمراجعة: "%s" في %s - %s.', new.title, new.city, new.district),
      new.id
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_notify_property_pending on public.properties;
create trigger trg_notify_property_pending
  after insert or update on public.properties
  for each row execute function public.notify_property_pending();

-- Server-side Anti-Leak Check for Chat Messages
create or replace function public.scan_message_anti_leak()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  normalized text;
  reason text := null;
  conv_status text;
  prop_id uuid;
  sender_name text;
  prop_title text;
  is_privileged boolean := false;
begin
  select status, property_id into conv_status, prop_id
    from public.conversations
    where id = new.conversation_id;

  if conv_status is null then
    raise exception 'المحادثة غير موجودة';
  end if;

  is_privileged := public.is_admin() or coalesce(auth.role(), '') = 'service_role';

  -- Prevent non-admin users from spoofing admin/system sender_role
  if not is_privileged and coalesce(new.sender_role, 'buyer') in ('admin', 'system') then
    new.sender_role := 'buyer';
  end if;

  -- Block non-admin writes when paused or closed
  if conv_status <> 'active' and not is_privileged then
    raise exception 'هذه المحادثة متوقفة حالياً من قبل الإدارة';
  end if;

  -- Admin & system messages skip anti-leak filter
  if is_privileged and coalesce(new.sender_role, 'admin') in ('admin', 'system') then
    update public.conversations set last_message_at = now() where id = new.conversation_id;
    return new;
  end if;

  -- Normalize Arabic-Indic, Persian & Fullwidth digits for phone detection
  normalized := translate(
    lower(coalesce(new.body, '')),
    '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹０１２３４５６７８９',
    '012345678901234567890123456789'
  );

  if regexp_replace(normalized, '[^0-9]', '', 'g') ~ '(01[0125][0-9]{8}|0020[0-9]{9,10}|201[0125][0-9]{8}|05[0-9]{8}|9665[0-9]{8}|[0-9]{8,})' then
    reason := 'محاولة إرسال رقم هاتف داخل المحادثة';
  elsif normalized ~ '(wa\.me|whatsapp|واتس|واتساب|t\.me|telegram|تلجرام|تليجرام|facebook\.com|fb\.com|فيسبوك|instagram\.com|انستا|انستجرام|mailto:|@[a-z0-9.-]+\.[a-z]{2,})' then
    reason := 'محاولة مشاركة رابط أو وسيلة تواصل خارجية';
  elsif normalized ~ '(نتقابل بره|نتقابل برا|خارج التطبيق|بره التطبيق|كلمني بره|تواصل خاص|ابعت رقمك|هات رقمك|رقمي)' then
    reason := 'محاولة تواصل أو مقابلة خارج المنصة';
  elsif coalesce(new.is_flagged, false) or coalesce(new.is_blocked, false) then
    reason := coalesce(nullif(trim(new.flag_reason), ''), 'مخالفة سياسة التواصل المراقب');
  end if;

  if reason is not null then
    new.is_flagged := true;
    new.is_blocked := true;
    new.flag_reason := reason;

    select full_name into sender_name from public.profiles where id = new.sender_id;
    if prop_id is not null then
      select title into prop_title from public.properties where id = prop_id;
    end if;

    update public.conversations
      set has_violation = true, last_message_at = now()
      where id = new.conversation_id;

    insert into public.notifications (recipient_id, for_admins_only, type, title, body, reference_id)
    values (
      null,
      true,
      'chat_violation',
      'مخالفة في محادثة مراقبة',
      format(
        '%s — المستخدم: %s%s.',
        reason,
        coalesce(nullif(trim(sender_name), ''), 'مستخدم'),
        case when prop_title is not null then format(' (عقار: %s)', prop_title) else '' end
      ),
      new.conversation_id
    );
  else
    update public.conversations set last_message_at = now() where id = new.conversation_id;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_scan_message_anti_leak on public.messages;
create trigger trg_scan_message_anti_leak
  before insert on public.messages
  for each row execute function public.scan_message_anti_leak();

-- =====================================================================
-- Enable RLS on ALL Tables
-- =====================================================================
alter table public.profiles enable row level security;
alter table public.user_private_details enable row level security;
alter table public.properties enable row level security;
alter table public.property_images enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;

-- 1. PROFILES
drop policy if exists "profiles_select_authenticated" on public.profiles;
create policy "profiles_select_authenticated"
  on public.profiles for select
  to authenticated
  using (true);

drop policy if exists "profiles_select_anon_public_lister" on public.profiles;
create policy "profiles_select_anon_public_lister"
  on public.profiles for select
  to anon
  using (
    exists (
      select 1 from public.properties p
      where p.status = 'approved'
        and (p.owner_id = profiles.id or p.broker_id = profiles.id)
    )
  );

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check (
    id = auth.uid()
    and role in ('buyer', 'seller')
    and is_banned = false
  );

drop policy if exists "profiles_update_own" on public.profiles;
drop policy if exists "profiles_update_own_or_admin" on public.profiles;
create policy "profiles_update_own_or_admin"
  on public.profiles for update
  to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

-- 2. USER PRIVATE DETAILS (strictly owner or admin)
create policy "private_details_select_self_or_admin"
  on public.user_private_details for select
  to authenticated
  using (user_id = auth.uid() or public.is_admin());

create policy "private_details_insert_self"
  on public.user_private_details for insert
  to authenticated
  with check (user_id = auth.uid() and not public.is_banned());

create policy "private_details_update_self_or_admin"
  on public.user_private_details for update
  to authenticated
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

-- 3. PROPERTIES
create policy "properties_select_visibility"
  on public.properties for select
  to authenticated
  using (
    status = 'approved'
    or owner_id = auth.uid()
    or broker_id = auth.uid()
    or public.is_admin()
  );

create policy "properties_select_public_approved"
  on public.properties for select
  to anon
  using (status = 'approved');

create policy "properties_insert_non_banned"
  on public.properties for insert
  to authenticated
  with check (owner_id = auth.uid() and not public.is_banned());

create policy "properties_update_owner_pending_or_admin"
  on public.properties for update
  to authenticated
  using ((owner_id = auth.uid() and status = 'pending_review' and not public.is_banned()) or public.is_admin())
  with check ((owner_id = auth.uid() and not public.is_banned()) or public.is_admin());

create policy "properties_delete_admin_only"
  on public.properties for delete
  to authenticated
  using (
    public.is_admin()
    or (owner_id = auth.uid() and status = 'pending_review' and not public.is_banned())
  );

-- 4. PROPERTY IMAGES
create policy "property_images_select_visible"
  on public.property_images for select
  to authenticated
  using (
    exists (
      select 1 from public.properties p
      where p.id = property_images.property_id
        and (p.status = 'approved' or p.owner_id = auth.uid() or p.broker_id = auth.uid() or public.is_admin())
    )
  );

create policy "property_images_select_public_approved"
  on public.property_images for select
  to anon
  using (
    exists (
      select 1 from public.properties p
      where p.id = property_images.property_id
        and p.status = 'approved'
    )
  );

create policy "property_images_insert_owner_or_admin"
  on public.property_images for insert
  to authenticated
  with check (
    not public.is_banned() and exists (
      select 1 from public.properties p
      where p.id = property_images.property_id
        and (p.owner_id = auth.uid() or public.is_admin())
    )
  );

create policy "property_images_update_owner_or_admin"
  on public.property_images for update
  to authenticated
  using (
    public.is_admin() or exists (
      select 1 from public.properties p
      where p.id = property_images.property_id
        and p.owner_id = auth.uid()
        and p.status = 'pending_review'
    )
  )
  with check (
    public.is_admin() or exists (
      select 1 from public.properties p
      where p.id = property_images.property_id
        and p.owner_id = auth.uid()
    )
  );

create policy "property_images_delete_owner_or_admin"
  on public.property_images for delete
  to authenticated
  using (
    public.is_admin() or exists (
      select 1 from public.properties p
      where p.id = property_images.property_id
        and p.owner_id = auth.uid()
        and p.status = 'pending_review'
    )
  );

-- 5. CONVERSATIONS
create policy "conversations_select_participants_or_admin"
  on public.conversations for select
  to authenticated
  using (buyer_id = auth.uid() or recipient_id = auth.uid() or public.is_admin());

create policy "conversations_insert_buyer_non_banned"
  on public.conversations for insert
  to authenticated
  with check (
    buyer_id = auth.uid()
    and not public.is_banned()
    and buyer_id <> recipient_id
    and exists (
      select 1 from public.properties p
      where p.id = conversations.property_id
        and p.status = 'approved'
    )
  );

create policy "conversations_update_admin_only"
  on public.conversations for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 6. MESSAGES
create policy "messages_select_participants_or_admin"
  on public.messages for select
  to authenticated
  using (
    public.is_admin() or exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id
        and (c.buyer_id = auth.uid() or c.recipient_id = auth.uid())
    )
  );

create policy "messages_insert_non_banned_participant_or_admin"
  on public.messages for insert
  to authenticated
  with check (
    sender_id = auth.uid()
    and not public.is_banned()
    and (
      (public.is_admin() and sender_role in ('admin', 'system'))
      or (
        sender_role in ('buyer', 'owner', 'broker')
        and exists (
          select 1 from public.conversations c
          where c.id = messages.conversation_id
            and c.status = 'active'
            and (c.buyer_id = auth.uid() or c.recipient_id = auth.uid())
        )
      )
    )
  );

-- 7. NOTIFICATIONS (Admin sees all; users see only their own non-admin-only notifications)
drop policy if exists "notifications_select_admin" on public.notifications;
create policy "notifications_select_admin"
  on public.notifications for select
  to authenticated
  using (
    public.is_admin()
    or (recipient_id = auth.uid() and coalesce(for_admins_only, false) = false)
  );

drop policy if exists "notifications_update_admin" on public.notifications;
create policy "notifications_update_admin"
  on public.notifications for update
  to authenticated
  using (
    public.is_admin()
    or (recipient_id = auth.uid() and coalesce(for_admins_only, false) = false)
  )
  with check (
    public.is_admin()
    or (recipient_id = auth.uid() and coalesce(for_admins_only, false) = false)
  );

-- 8. SUPPORT TICKETS (User creates/reads own; Admin manages all)
drop trigger if exists trg_support_tickets_updated_at on public.support_tickets;
create trigger trg_support_tickets_updated_at
  before update on public.support_tickets
  for each row execute function public.set_updated_at();

alter table public.support_tickets enable row level security;

create policy "support_tickets_select_own_or_admin"
  on public.support_tickets for select
  to authenticated
  using (user_id = auth.uid() or public.is_admin());

create policy "support_tickets_insert_own"
  on public.support_tickets for insert
  to authenticated
  with check (user_id = auth.uid());

create policy "support_tickets_update_admin"
  on public.support_tickets for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- =====================================================================
-- Explicit Table & Function Grants (Fixes PostgreSQL 42501 errors)
-- RLS policies above strictly enforce per-row authorization.
-- =====================================================================
grant usage on schema public to anon, authenticated;

grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_banned() to authenticated;
grant execute on function public.switch_my_account_role(text) to authenticated;

-- Public (unauthenticated) browsing of approved listings only
grant select on public.properties to anon;
grant select on public.property_images to anon;
grant select (id, full_name, avatar_url, role, is_verified) on public.profiles to anon;

-- Authenticated users (per-row access enforced by RLS)
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update on public.user_private_details to authenticated;
grant select, insert, update, delete on public.properties to authenticated;
grant select, insert, update, delete on public.property_images to authenticated;
grant select, insert, update on public.conversations to authenticated;
grant select, insert on public.messages to authenticated;
grant select, update on public.notifications to authenticated;
grant select, insert, update on public.support_tickets to authenticated;
