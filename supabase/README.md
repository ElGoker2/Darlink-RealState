# Supabase Setup — أركان للعقارات (Arkan Real Estate Platform)

Both **`web_dashboard_react/`** (Admin & Staff RTL Dashboard) and **`mobile_flutter/`** (Seller & Buyer RTL Mobile App) connect to the **exact same Supabase project**.

## 1. Run SQL Scripts in Order
Open your Supabase Dashboard → **SQL Editor**, and run:
1. `001_schema.sql` — tables, constraints, indexes, and Realtime publication.
2. `002_rls_and_triggers.sql` — Row Level Security (RLS), role/privilege protection, auto-profile creation, notifications triggers, and server-side anti-leak chat filter.
3. `003_storage.sql` — `property-images` bucket (5 MB, JPEG/PNG/WebP) + folder-scoped RLS policies.

## 2. Promote Your First Admin Account
Sign up once via either the Flutter app or Supabase Auth Dashboard, then run:
```sql
update public.profiles
set role = 'admin'
where email = 'admin@yourdomain.com';
```

## 3. Configure Environment Variables
Copy the same **Project URL** and **Anon Key** (never `service_role` key!) into:
- Root live preview: `.env` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`)
- Standalone React dashboard: `web_dashboard_react/.env` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`)
- Flutter mobile app: `mobile_flutter/.env` (`SUPABASE_URL`, `SUPABASE_ANON_KEY`)

## 4. Security Architecture Summary
- `user_private_details` (National ID & phone) is strictly readable only by the owner themselves and verified `admin` accounts.
- `properties` submitted from Flutter always enter `pending_review` (enforced by database trigger).
- Buyers only see `approved` listings via RLS.
- Banned users (`is_banned = true`) are blocked from creating properties, uploading images, starting conversations, or sending messages at the database layer.
- Messages are scanned both client-side (instant Arabic/English warning) and server-side (`scan_message_anti_leak` trigger) for plain/spaced/worded phone numbers, external links, and off-platform meetup attempts.
