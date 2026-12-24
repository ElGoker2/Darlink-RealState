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
grant select (id, full_name, avatar_url, role) on public.profiles to anon;

grant select, insert, update on public.profiles to authenticated;
grant select, insert, update on public.user_private_details to authenticated;
grant select, insert, update, delete on public.properties to authenticated;
grant select, insert, update, delete on public.property_images to authenticated;
grant select, insert, update on public.conversations to authenticated;
grant select, insert on public.messages to authenticated;
grant select, update on public.notifications to authenticated;
grant select, insert, update on public.support_tickets to authenticated;

alter table public.profiles
  add column if not exists email text;

alter table public.user_private_details
  add column if not exists full_name text;

alter table public.property_images
  add column if not exists public_url text;

alter table public.property_images
  add column if not exists is_flagged_for_review boolean not null default false;

alter table public.conversations
  add column if not exists last_message_at timestamptz not null default now();

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check (id = auth.uid() and role in ('buyer', 'seller') and is_banned = false);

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
    purpose: 'محادثات المشتري مع السمسار (broker) أو المالك (owner) وحالة الرقابة.',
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
