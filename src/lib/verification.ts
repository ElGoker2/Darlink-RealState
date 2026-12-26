const VERIFIED_STORAGE_KEY = 'estora_verified_users_v1';

function readVerifiedMap(): Record<string, boolean> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(VERIFIED_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, boolean>;
    }
    return {};
  } catch {
    return {};
  }
}

export function clearLocalUserVerified(userId?: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (!userId) {
      window.localStorage.removeItem(VERIFIED_STORAGE_KEY);
      return;
    }
    const current = readVerifiedMap();
    if (!(userId in current)) return;
    delete current[userId];
    window.localStorage.setItem(VERIFIED_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage errors
  }
}

export function isUserVerified(
  user: { id?: string; is_verified?: boolean | null } | null | undefined
): boolean {
  if (!user) return false;
  return Boolean(user.is_verified);
}
