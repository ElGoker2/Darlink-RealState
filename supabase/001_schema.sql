-- =====================================================================
-- Arkan Real Estate Platform — Supabase PostgreSQL Schema
-- File: supabase/001_schema.sql
-- Run first in Supabase SQL Editor
-- =====================================================================

create extension if not exists "pgcrypto";

-- 1. Profiles (public user metadata linked to auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  email text,
  avatar_url text,
  role text not null default 'buyer'
    check (role in ('buyer', 'seller', 'broker', 'admin')),
  is_verified boolean not null default false,
  is_banned boolean not null default false,
  ban_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_role on public.profiles (role);
create index if not exists idx_profiles_is_banned on public.profiles (is_banned);

-- 2. Private User Details (Admin + owner only — strictly protected via RLS)
create table if not exists public.user_private_details (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  full_name text,
  national_id text not null check (char_length(trim(national_id)) >= 8),
  phone text not null check (char_length(trim(phone)) >= 8),
  updated_at timestamptz not null default now()
);

-- 3. Properties
create table if not exists public.properties (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  broker_id uuid references public.profiles (id) on delete set null,
  title text not null check (char_length(trim(title)) >= 5),
  description text default '',
  property_type text not null
    check (property_type in ('apartment', 'villa', 'duplex', 'studio', 'office', 'land', 'shop', 'chalet')),
  price numeric(14, 2) not null check (price > 0),
  payment_terms text not null
    check (payment_terms in ('cash', 'installments', 'cash_or_installments', 'mortgage')),
  area_sqm numeric(10, 2) not null check (area_sqm > 0),
  rooms integer not null default 0 check (rooms >= 0),
  bathrooms integer not null default 0 check (bathrooms >= 0),
  floor_number integer not null default 0,
  finishing_status text not null
    check (finishing_status in ('core_shell', 'semi_finished', 'super_lux', 'ultra_lux', 'furnished')),
  city text not null,
  district text not null,
  full_address text not null,
  orientation text not null
    check (orientation in ('قبلي', 'بحري', 'شرقي', 'غربي', 'ناصية / متعدد', 'بحري شرقي', 'بحري غربي', 'قبلي شرقي', 'قبلي غربي')),
  status text not null default 'pending_review'
    check (status in ('pending_review', 'approved', 'rejected')),
  rejection_reason text,
  images_checked_no_phone boolean not null default false,
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_properties_status on public.properties (status);
create index if not exists idx_properties_owner on public.properties (owner_id);
create index if not exists idx_properties_broker on public.properties (broker_id);
create index if not exists idx_properties_city_price on public.properties (city, price);
create index if not exists idx_properties_orientation on public.properties (orientation);

-- 4. Property Images (stored in Supabase Storage bucket: property-images)
create table if not exists public.property_images (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  storage_path text not null,
  public_url text not null,
  sort_order integer not null default 0,
  is_cover boolean not null default false,
  is_flagged_for_review boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_property_images_property on public.property_images (property_id, sort_order);

-- 5. Monitored Conversations (Buyer <-> Broker or Property Owner)
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  buyer_id uuid not null references public.profiles (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  counterparty_type text not null check (counterparty_type in ('broker', 'owner')),
  status text not null default 'active'
    check (status in ('active', 'paused', 'closed_by_admin')),
  admin_joined boolean not null default false,
  joined_admin_id uuid references public.profiles (id) on delete set null,
  has_violation boolean not null default false,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint uq_conversation_participants unique (property_id, buyer_id, recipient_id)
);

create index if not exists idx_conversations_status on public.conversations (status);
create index if not exists idx_conversations_violation on public.conversations (has_violation);
create index if not exists idx_conversations_last_msg on public.conversations (last_message_at desc);

-- 6. Chat Messages
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  sender_role text not null
    check (sender_role in ('buyer', 'owner', 'broker', 'admin', 'system')),
  body text not null check (char_length(trim(body)) >= 1 and char_length(body) <= 2000),
  is_flagged boolean not null default false,
  is_blocked boolean not null default false,
  flag_reason text,
  created_at timestamptz not null default now()
);

create index if not exists idx_messages_conversation on public.messages (conversation_id, created_at asc);
create index if not exists idx_messages_flagged on public.messages (is_flagged) where is_flagged = true;

-- 7. Notifications & Activity Center (Admin & User notifications)
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid references public.profiles (id) on delete cascade,
  for_admins_only boolean not null default true,
  type text not null
    check (type in ('new_signup', 'property_pending', 'chat_violation', 'system')),
  title text not null,
  body text not null,
  reference_id uuid,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_unread on public.notifications (is_read, created_at desc);
create index if not exists idx_notifications_recipient on public.notifications (recipient_id, is_read);

-- 8. Support Tickets (Dedicated inquiries/complaints separate from monitored property chats)
create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  property_id uuid references public.properties (id) on delete set null,
  subject text not null check (char_length(trim(subject)) >= 3 and char_length(subject) <= 160),
  message text not null check (char_length(trim(message)) >= 10 and char_length(message) <= 3000),
  status text not null default 'open'
    check (status in ('open', 'in_progress', 'resolved', 'closed')),
  admin_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_support_tickets_user on public.support_tickets (user_id, created_at desc);
create index if not exists idx_support_tickets_status on public.support_tickets (status, created_at desc);

-- Enable Realtime Replication for Admin Dashboard & Mobile Chat
alter publication supabase_realtime add table public.notifications;
alter publication supabase_realtime add table public.properties;
alter publication supabase_realtime add table public.property_images;
alter publication supabase_realtime add table public.conversations;
alter publication supabase_realtime add table public.messages;
alter publication supabase_realtime add table public.profiles;
alter publication supabase_realtime add table public.support_tickets;
