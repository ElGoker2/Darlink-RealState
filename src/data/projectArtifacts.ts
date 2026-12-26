export const PROJECT_TREE = `arkan-real-estate-platform/
├── supabase/
│   ├── 001_schema.sql              # الجداول والقيود وتفعيل Realtime
│   ├── 002_rls_and_triggers.sql    # سياسات RLS وصلاحيات GRANT وفلتر منع التسريب
│   ├── 003_storage.sql             # سلة property-images وسياسات الرفع الآمن
│   ├── 004_fix_grants.sql          # إصلاح سريع لصلاحيات الجداول (42501)
│   └── README.md                   # دليل إعداد Supabase المشترك
│
├── web_dashboard_react/            # تطبيق الويب (React + Tailwind - RTL)
│   ├── .env.example
│   ├── package.json
│   ├── index.html
│   ├── vite.config.ts
│   └── src/
│       ├── lib/supabase.ts         # اتصال Supabase عبر متغيرات Vite
│       ├── lib/antiLeak.ts         # فاحص منع الأرقام والروابط (عربي/إنجليزي)
│       ├── services/dashboardService.ts
│       └── components/
│           ├── NotificationsView.tsx
│           ├── PropertyQueueView.tsx
│           ├── UsersManagementView.tsx
│           ├── LiveChatMonitorView.tsx
│           └── ProjectSetupView.tsx
│
└── mobile_flutter/                 # تطبيق الموبايل (Flutter / Dart - RTL)
    ├── .env.example
    ├── pubspec.yaml
    └── lib/
        ├── main.dart
        ├── core/supabase_config.dart
        ├── core/anti_leak.dart
        ├── models/models.dart
        ├── services/
        │   ├── auth_service.dart
        │   ├── property_service.dart
        │   └── chat_service.dart
        └── screens/
            ├── auth_screen.dart
            ├── buyer_browse_screen.dart
            ├── property_detail_screen.dart
            ├── seller_lister_screen.dart
            ├── conversations_list_screen.dart
            ├── monitored_chat_screen.dart
            └── profile_screen.dart`;

export const REACT_ENV_EXAMPLE = `VITE_SUPABASE_URL="https://YOUR_PROJECT_REF.supabase.co"
VITE_SUPABASE_ANON_KEY="YOUR_SUPABASE_ANON_KEY"`;

export const FLUTTER_ENV_EXAMPLE = `SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY`;

export const RUN_COMMANDS = {
  react: `cd web_dashboard_react
cp .env.example .env
npm install
npm run dev`,
  flutter: `cd mobile_flutter
cp .env.example .env
flutter pub get
flutter run`,
};

export const ADMIN_PROMOTE_SQL = `update public.profiles
set role = 'admin'
where email = 'admin@yourdomain.com';`;

export const FIX_GRANTS_SQL = `-- Run once in Supabase SQL Editor to grant missing table permissions (fixes 42501)
grant usage on schema public to anon, authenticated;

grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_banned() to authenticated;

grant select on public.properties to anon;
grant select on public.property_images to anon;
grant select (id, full_name, avatar_url, role, is_verified) on public.profiles to anon;

grant select, insert, update on public.profiles to authenticated;
grant select, insert, update on public.user_private_details to authenticated;
grant select, insert, update, delete on public.properties to authenticated;
grant select, insert, update, delete on public.property_images to authenticated;
grant select, insert, update on public.conversations to authenticated;
revoke update on public.messages from authenticated;
grant select, insert on public.messages to authenticated;
grant select, update on public.notifications to authenticated;
grant select, insert, update on public.support_tickets to authenticated;

alter table public.profiles
  add column if not exists email text;

alter table public.profiles
  add column if not exists is_verified boolean not null default false;

alter table public.user_private_details
  add column if not exists full_name text;

alter table public.property_images
  add column if not exists public_url text;

alter table public.property_images
  add column if not exists is_flagged_for_review boolean not null default false;

alter table public.conversations
  add column if not exists last_message_at timestamptz not null default now();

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

grant execute on function public.switch_my_account_role(text) to authenticated;

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check (id = auth.uid() and role in ('buyer', 'seller') and is_banned = false);

drop policy if exists "profiles_update_own" on public.profiles;
drop policy if exists "profiles_update_own_or_admin" on public.profiles;
create policy "profiles_update_own_or_admin"
  on public.profiles for update
  to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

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

drop policy if exists "property_images_select_public_approved" on public.property_images;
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

drop policy if exists "property_images_update_owner_or_admin" on public.property_images;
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

drop policy if exists "properties_delete_admin_only" on public.properties;
create policy "properties_delete_admin_only"
  on public.properties for delete
  to authenticated
  using (
    public.is_admin()
    or (owner_id = auth.uid() and status = 'pending_review' and not public.is_banned())
  );

drop policy if exists "conversations_select_participants_or_admin" on public.conversations;
create policy "conversations_select_participants_or_admin"
  on public.conversations for select
  to authenticated
  using (buyer_id = auth.uid() or recipient_id = auth.uid() or public.is_admin());

drop policy if exists "conversations_insert_buyer_non_banned" on public.conversations;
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

drop policy if exists "messages_select_participants_or_admin" on public.messages;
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

drop policy if exists "messages_insert_non_banned_participant_or_admin" on public.messages;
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

create or replace function public.cleanup_deleted_property_dependents()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if to_regclass('public.support_tickets') is not null then
    update public.support_tickets set property_id = null where property_id = old.id;
  end if;
  if to_regclass('public.messages') is not null and to_regclass('public.conversations') is not null then
    delete from public.messages
      where conversation_id in (select id from public.conversations where property_id = old.id);
    delete from public.conversations where property_id = old.id;
  end if;
  if to_regclass('public.property_images') is not null then
    delete from public.property_images where property_id = old.id;
  end if;
  if to_regclass('public.notifications') is not null then
    delete from public.notifications where reference_id = old.id;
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

  if not is_privileged and coalesce(new.sender_role, 'buyer') in ('admin', 'system') then
    new.sender_role := 'buyer';
  end if;

  if conv_status <> 'active' and not is_privileged then
    raise exception 'هذه المحادثة متوقفة حالياً من قبل الإدارة';
  end if;

  if is_privileged and coalesce(new.sender_role, 'admin') in ('admin', 'system') then
    update public.conversations set last_message_at = now() where id = new.conversation_id;
    return new;
  end if;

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

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'notifications',
    'properties',
    'property_images',
    'conversations',
    'messages',
    'profiles',
    'support_tickets'
  ] loop
    if to_regclass('public.' || tbl) is not null then
      begin
        execute format('alter publication supabase_realtime add table public.%I', tbl);
      exception when duplicate_object then
        null;
      end;
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';`;

export const SCHEMA_TABLES = [
  {
    name: 'profiles',
    purpose: 'بيانات المستخدمين العامة، الصلاحيات (buyer / seller / broker / admin)، وحالة الحظر.',
    rls: 'القراءة للمسجلين، تعديل الأدوار والحظر للإدارة فقط.',
  },
  {
    name: 'user_private_details',
    purpose: 'الرقم القومي ورقم الهاتف للملاك والبائعين.',
    rls: 'سري للغاية: يقرأه صاحب الحساب أو مسؤول الإدارة فقط.',
  },
  {
    name: 'properties',
    purpose: 'تفاصيل العقار الكاملة (المواصفات، السعر، الاتجاه قبلي/بحري، حالة المراجعة).',
    rls: 'المشترون يرون approved فقط؛ الإضافة تدخل دائماً pending_review.',
  },
  {
    name: 'property_images',
    purpose: 'مسارات وروابط صور العقار داخل سلة property-images.',
    rls: 'متوافقة مع صلاحية رؤية العقار؛ الحظر يمنع الرفع.',
  },
  {
    name: 'conversations',
    purpose: 'محادثات المشتري مع الأدمن الوسيط (broker) أو المالك (owner) وحالة الرقابة.',
    rls: 'أطراف المحادثة والإدارة فقط؛ تغيير الحالة للإدارة فقط.',
  },
  {
    name: 'messages',
    purpose: 'رسائل المحادثات مع أعلام المخالفة والحجب التلقائي.',
    rls: 'محمية بـ Trigger سيرفر لفحص الأرقام والروابط قبل الحفظ.',
  },
  {
    name: 'notifications',
    purpose: 'إشعارات التسجيل الجديد، مراجعة العقارات، ومخالفات المحادثات.',
    rls: 'قراءة وتحديث لمسؤولي الإدارة فقط مع بث Realtime.',
  },
];
