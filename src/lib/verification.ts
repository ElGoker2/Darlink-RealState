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

export const VERIFICATION_CHANGED_EVENT = 'estora:verification-changed';

export function setLocalUserVerified(userId: string, verified: boolean): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    const current = readVerifiedMap();
    current[userId] = verified;
    window.localStorage.setItem(VERIFIED_STORAGE_KEY, JSON.stringify(current));
    window.dispatchEvent(
      new CustomEvent(VERIFICATION_CHANGED_EVENT, {
        detail: { userId, verified },
      })
    );
  } catch {
    // Ignore storage quota / privacy mode issues
  }
}

export function getLocalUserVerified(userId: string): boolean | undefined {
  if (!userId) return undefined;
  const map = readVerifiedMap();
  return Object.prototype.hasOwnProperty.call(map, userId)
    ? Boolean(map[userId])
    : undefined;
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
  if (typeof user.is_verified === 'boolean') return user.is_verified;
  if (user.id) {
    const localOverride = getLocalUserVerified(user.id);
    if (typeof localOverride === 'boolean') return localOverride;
  }
  return false;
}
