export type UserRole = 'buyer' | 'seller' | 'broker' | 'admin';

export type PropertyStatus = 'pending_review' | 'approved' | 'rejected';

export type PropertyType =
  | 'apartment'
  | 'villa'
  | 'duplex'
  | 'studio'
  | 'office'
  | 'land'
  | 'shop'
  | 'chalet';

export type PaymentTerms =
  | 'cash'
  | 'installments'
  | 'cash_or_installments'
  | 'mortgage';

export type FinishingStatus =
  | 'core_shell'
  | 'semi_finished'
  | 'super_lux'
  | 'ultra_lux'
  | 'furnished';

export type Orientation =
  | 'قبلي'
  | 'بحري'
  | 'شرقي'
  | 'غربي'
  | 'ناصية / متعدد'
  | 'بحري شرقي'
  | 'بحري غربي'
  | 'قبلي شرقي'
  | 'قبلي غربي';

export type ConversationStatus = 'active' | 'closed_by_admin';

export type NotificationType =
  | 'new_signup'
  | 'property_pending'
  | 'chat_violation'
  | 'system';

export interface Profile {
  id: string;
  full_name: string;
  email?: string | null;
  avatar_url: string | null;
  role: UserRole;
  is_verified?: boolean;
  is_banned: boolean;
  ban_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface UserPrivateDetails {
  user_id: string;
  full_name?: string | null;
  national_id: string;
  phone: string;
  updated_at: string;
}

export interface PropertyImage {
  id: string;
  property_id: string;
  storage_path: string;
  public_url: string;
  sort_order: number;
  is_cover: boolean;
  is_flagged_for_review?: boolean;
  created_at: string;
}

export interface PropertyRecord {
  id: string;
  owner_id: string;
  broker_id: string | null;
  title: string;
  description: string | null;
  property_type: PropertyType;
  offer_type?: 'sale' | 'rent';
  rent_period?: 'monthly' | 'quarterly' | 'yearly';
  price: number;
  payment_terms: PaymentTerms;
  area_sqm: number;
  rooms: number;
  bathrooms: number;
  floor_number: number;
  finishing_status: FinishingStatus;
  city: string;
  district: string;
  full_address: string;
  orientation: Orientation;
  status: PropertyStatus;
  rejection_reason: string | null;
  images_checked_no_phone: boolean;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
  owner?: Pick<Profile, 'id' | 'full_name' | 'email' | 'role' | 'avatar_url' | 'is_banned' | 'is_verified'>;
  broker?: Pick<Profile, 'id' | 'full_name' | 'email' | 'role' | 'avatar_url' | 'is_verified'> | null;
  property_images?: PropertyImage[];
  deed_images?: PropertyImage[];
}

export interface ConversationRecord {
  id: string;
  property_id: string;
  buyer_id: string;
  counterparty_id: string;
  counterparty_type: 'broker' | 'owner';
  status: ConversationStatus;
  admin_joined: boolean;
  joined_admin_id: string | null;
  has_violation: boolean;
  violation_count?: number;
  violation_senders?: Array<{
    id: string;
    name: string;
    role: string;
    reason: string;
    created_at: string;
  }>;
  last_message_at: string;
  created_at: string;
  property?: Pick<PropertyRecord, 'id' | 'title' | 'city' | 'district'> & {
    owner_id?: string;
  };
  buyer?: Pick<Profile, 'id' | 'full_name' | 'email' | 'is_banned' | 'is_verified'>;
  counterparty?: Pick<Profile, 'id' | 'full_name' | 'email' | 'role' | 'is_banned' | 'is_verified'>;
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  sender_role: 'buyer' | 'owner' | 'broker' | 'admin' | 'system';
  body: string;
  is_flagged: boolean;
  is_blocked: boolean;
  flag_reason: string | null;
  created_at: string;
  sender?: Pick<Profile, 'id' | 'full_name' | 'role'>;
}

export interface NotificationRecord {
  id: string;
  recipient_id?: string | null;
  for_admins_only?: boolean;
  type: NotificationType;
  title: string;
  body?: string;
  message: string;
  reference_id?: string | null;
  entity_type: 'profile' | 'property' | 'conversation' | null;
  entity_id: string | null;
  is_read: boolean;
  created_at: string;
}

export type SupportTicketStatus = 'open' | 'in_progress' | 'resolved' | 'closed';

export interface SupportTicketRecord {
  id: string;
  user_id: string;
  property_id: string | null;
  subject: string;
  message: string;
  status: SupportTicketStatus;
  admin_notes: string | null;
  created_at: string;
  updated_at: string;
  user?: Pick<Profile, 'id' | 'full_name' | 'email' | 'role'> | null;
  property?: Pick<PropertyRecord, 'id' | 'title' | 'city'> | null;
}

export type DashboardSection =
  | 'notifications'
  | 'properties'
  | 'users'
  | 'chats'
  | 'setup';
