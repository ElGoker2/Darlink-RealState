import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  isDeletedAccountError,
  notifyDeletedAccountDetected,
} from './normalizers';
import { clearAllLocalSessionArtifacts } from './roleFallback';

const supabaseUrl = (import.meta.env?.VITE_SUPABASE_URL ?? '').trim();
const supabaseAnonKey = (import.meta.env?.VITE_SUPABASE_ANON_KEY ?? '').trim();

const isPlaceholder = (value: string) =>
  !value ||
  value.includes('YOUR_PROJECT_REF') ||
  value.includes('YOUR_SUPABASE_ANON_KEY');

export const isSupabaseConfigured =
  !isPlaceholder(supabaseUrl) &&
  !isPlaceholder(supabaseAnonKey) &&
  /^https:\/\/.+/i.test(supabaseUrl);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    })
  : null;

/**
 * Ensures an active authenticated Supabase session exists before running
 * RLS-protected writes, attempting a silent token refresh if needed.
 */
export async function ensureActiveSession() {
  if (!supabase) {
    throw new Error('لم يتم ضبط إعدادات الاتصال بقاعدة البيانات (Supabase).');
  }

  const { data: sessionData, error: sessionError } =
    await supabase.auth.getSession();

  if (sessionError) {
    console.error('[auth] getSession failed:', sessionError);
    if (isDeletedAccountError(sessionError)) {
      await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
      clearAllLocalSessionArtifacts();
      notifyDeletedAccountDetected();
    }
    throw sessionError;
  }

  if (sessionData.session?.access_token) {
    return sessionData.session;
  }

  const { data: refreshed, error: refreshError } =
    await supabase.auth.refreshSession();

  if (refreshError || !refreshed.session?.access_token) {
    if (refreshError) {
      console.error('[auth] refreshSession failed:', refreshError);
      if (isDeletedAccountError(refreshError)) {
        await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
        clearAllLocalSessionArtifacts();
        notifyDeletedAccountDetected();
      }
    }
    throw new Error(
      'انتهت صلاحية جلسة تسجيل الدخول. يرجى تسجيل الخروج ثم الدخول مجدداً. (No active session)'
    );
  }

  return refreshed.session;
}

