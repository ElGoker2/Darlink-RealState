import { clearLocalUserVerified } from './verification';

const ROLE_OVERRIDE_STORAGE_KEY = 'darlink_role_override_v1';
const KNOWN_PROFILES_STORAGE_KEY = 'darlink_known_profiles_v1';

export type SelfAssignableRole = 'buyer' | 'seller';

export function isSelfAssignableRole(value: unknown): value is SelfAssignableRole {
  return value === 'buyer' || value === 'seller';
}

function readRoleOverrideMap(): Record<string, SelfAssignableRole> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(ROLE_OVERRIDE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const clean: Record<string, SelfAssignableRole> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (isSelfAssignableRole(v)) {
        clean[k] = v;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function writeRoleOverrideMap(map: Record<string, SelfAssignableRole>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ROLE_OVERRIDE_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function getLocalRoleOverride(userId: string): SelfAssignableRole | null {
  if (!userId) return null;
  const map = readRoleOverrideMap();
  return map[userId] ?? null;
}

export function setLocalRoleOverride(
  userId: string,
  role: SelfAssignableRole
): void {
  if (!userId) return;
  const map = readRoleOverrideMap();
  map[userId] = role;
  writeRoleOverrideMap(map);
}

export function clearLocalRoleOverride(userId: string): void {
  if (!userId) return;
  const map = readRoleOverrideMap();
  if (!(userId in map)) return;
  delete map[userId];
  writeRoleOverrideMap(map);
}

export function isRlsPolicyError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const obj = err as { code?: unknown; message?: unknown };
  const code = typeof obj.code === 'string' ? obj.code : '';
  const msg = typeof obj.message === 'string' ? obj.message.toLowerCase() : '';
  return (
    code === '42501' ||
    msg.includes('row-level security') ||
    msg.includes('permission denied')
  );
}

function readKnownProfiles(): Record<string, boolean> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(KNOWN_PROFILES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, boolean>)
      : {};
  } catch {
    return {};
  }
}

export function markKnownProfileSession(userId: string): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    const map = readKnownProfiles();
    if (map[userId]) return;
    map[userId] = true;
    window.localStorage.setItem(KNOWN_PROFILES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota issues
  }
}

export function hasKnownProfileSession(userId: string): boolean {
  if (!userId) return false;
  return Boolean(readKnownProfiles()[userId]);
}

export function clearKnownProfileSession(userId?: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (!userId) {
      window.localStorage.removeItem(KNOWN_PROFILES_STORAGE_KEY);
      return;
    }
    const map = readKnownProfiles();
    if (!(userId in map)) return;
    delete map[userId];
    window.localStorage.setItem(KNOWN_PROFILES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Clears cached client-side auth/session artifacts (role overrides, chat unread
 * timestamps, verification cache, known-profile marker, and Supabase auth tokens).
 */
export function clearAllLocalSessionArtifacts(userId?: string): void {
  if (typeof window === 'undefined') return;
  try {
    clearKnownProfileSession(userId);
    clearLocalUserVerified(userId);

    if (userId) {
      clearLocalRoleOverride(userId);
      window.localStorage.removeItem(`arkan:chat_last_seen:${userId}`);
    } else {
      window.localStorage.removeItem(ROLE_OVERRIDE_STORAGE_KEY);
      for (let i = window.localStorage.length - 1; i >= 0; i -= 1) {
        const key = window.localStorage.key(i);
        if (key && key.startsWith('arkan:chat_last_seen:')) {
          window.localStorage.removeItem(key);
        }
      }
    }

    for (const store of [window.localStorage, window.sessionStorage]) {
      for (let i = store.length - 1; i >= 0; i -= 1) {
        const key = store.key(i);
        if (key && /^sb-.*-auth-token/i.test(key)) {
          store.removeItem(key);
        }
      }
    }
  } catch {
    // Ignore storage access errors in private browsing
  }
}
