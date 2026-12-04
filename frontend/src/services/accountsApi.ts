import type { AccountsUser, AccountProfile } from '../types/auth';

// Local dev with no env uses the same-origin /api proxy in vite.config.ts, so
// the sign-in check gets a clean 401 (signed out) instead of a refused port.
export const ACCOUNTS_API_URL =
  import.meta.env.VITE_EMPOWERED_ACCOUNTS_URL || (import.meta.env.DEV ? '' : 'http://localhost:3001');

export const ACCOUNTS_WEB_URL =
  import.meta.env.VITE_EMPOWERED_ACCOUNTS_WEB_URL || 'https://ev-accounts.onrender.com';

/**
 * Dedicated fetch wrapper for the Empowered Accounts API.
 * Do NOT use credentials: 'include' — accounts API is a different origin
 * and uses Bearer token auth only (no cookies).
 */
export async function accountsApiFetch<T>(
  path: string,
  options?: RequestInit
): Promise<T> {
  const mergedHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options?.headers as Record<string, string>),
  };

  const response = await fetch(`${ACCOUNTS_API_URL}${path}`, {
    ...options,
    headers: mergedHeaders,
  });

  if (!response.ok) {
    let errorData: unknown;
    try {
      errorData = await response.json();
    } catch {
      errorData = { error: `HTTP ${response.status} ${response.statusText}` };
    }
    throw errorData;
  }

  return response.json() as Promise<T>;
}

/**
 * ⚠ THE REFRESH TOKEN IS NEVER HELD BY THIS PAGE (security audit F6-04).
 *
 * It used to live in localStorage as `ev_refresh_token`, where any script on
 * this origin could copy it — and a refresh token outlives the access token by
 * weeks. The accounts API already keeps it in an httpOnly cookie
 * (`ev_session`, or `ev_wos_session` for a WorkOS sign-in) that no script can
 * read, and `/api/auth/session` trades that cookie for a fresh access token.
 * So the page keeps only the short-lived access token, in memory, and asks
 * the cookie for a new one on reload and on a 401.
 *
 * This key is removed on start-up so a token stored by an older build does
 * not linger in the browser.
 */
export const LEGACY_REFRESH_TOKEN_KEY = 'ev_refresh_token';

export function purgeLegacyRefreshToken(): void {
  try {
    localStorage.removeItem(LEGACY_REFRESH_TOKEN_KEY);
  } catch {
    // Storage can be unavailable (private mode, blocked site data); nothing to purge then.
  }
}

/** Read `sub` and `email` from a JWT without verifying it (the API verifies). */
function userFromAccessToken(accessToken: string): AccountsUser {
  try {
    const part = accessToken.split('.')[1] ?? '';
    const json = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')));
    return { id: json.sub || '', email: json.email || '', tier: 'inform' };
  } catch {
    return { id: '', email: '', tier: 'inform' };
  }
}

/**
 * Restore a signed-in session from the accounts cookie.
 * Returns the access token and the user, or null when there is no session.
 * The profile is fetched for the authoritative tier and name; if that call
 * fails the user is read from the token itself, with tier 'inform'.
 */
export async function restoreSession(): Promise<{
  access_token: string;
  user: AccountsUser;
  profile: AccountProfile | null;
} | null> {
  const session = await sessionFromCookie();
  if (session.status !== 'authenticated') return null;
  let profile: AccountProfile | null = null;
  try {
    profile = await fetchAccountProfile(session.access_token);
  } catch {
    profile = null;
  }
  const user: AccountsUser = profile
    ? { id: profile.id, email: profile.email, tier: profile.tier, analyticsId: profile.analytics_id ?? null }
    : userFromAccessToken(session.access_token);
  return { access_token: session.access_token, user, profile };
}

/**
 * Fetch the full account profile from the Empowered Accounts API.
 * Requires a valid Bearer access token.
 */
export async function fetchAccountProfile(accessToken: string): Promise<AccountProfile> {
  return accountsApiFetch<AccountProfile>('/api/account/me', {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
}

export type CookieSession =
  | { status: 'authenticated'; access_token: string }
  | { status: 'signed_out' }
  | { status: 'unavailable' };

/**
 * Trade the accounts API's httpOnly session cookie for a fresh access token.
 *
 * - `authenticated`: a new access token. Any refresh token in the reply is
 *   ignored on purpose — the cookie already holds it, rotated by the server.
 * - `signed_out`: 401, no session or a revoked one.
 * - `unavailable`: the server or network failed. The session may well be fine,
 *   so a caller must not sign the visitor out on this.
 *
 * Uses raw fetch with credentials: 'include' — accountsApiFetch omits
 * credentials (Bearer-only), so this bypasses it.
 */
export async function sessionFromCookie(): Promise<CookieSession> {
  const url = `${ACCOUNTS_API_URL}/api/auth/session`;

  const attempt = async (): Promise<CookieSession | 'retry'> => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3000);
    try {
      const res = await fetch(url, { credentials: 'include', signal: controller.signal });
      if (res.status === 401) return { status: 'signed_out' };
      if (!res.ok) return 'retry';
      const body = (await res.json()) as { access_token?: string };
      return body.access_token
        ? { status: 'authenticated', access_token: body.access_token }
        : { status: 'signed_out' };
    } catch {
      return 'retry';
    } finally {
      clearTimeout(timeoutId);
    }
  };

  const first = await attempt();
  if (first !== 'retry') return first;
  // 5xx or network error: retry once after 1s.
  await new Promise((r) => setTimeout(r, 1000));
  const second = await attempt();
  return second === 'retry' ? { status: 'unavailable' } : second;
}
