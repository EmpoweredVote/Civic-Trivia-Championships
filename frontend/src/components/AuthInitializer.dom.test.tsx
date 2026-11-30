import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { AuthInitializer } from './AuthInitializer';
import { useAuthStore } from '../store/authStore';
import { apiRequest } from '../services/api';
import { authService } from '../services/authService';

/**
 * Security audit 2026-12, finding F6-04: Civic Trivia kept the visitor's REFRESH token in
 * localStorage (`ev_refresh_token`), where any script on the origin could copy it, and it
 * outlives the access token by weeks. The accounts API already holds that token in an
 * httpOnly cookie and trades it for an access token at `/api/auth/session`.
 *
 * These tests plant a recognisable refresh token in EVERY server reply that carries one, then
 * read every value in both storage areas. The old code fails them: it wrote the token back to
 * localStorage on restore. The positive control is the first test's "before" check — the
 * scan does see a planted value.
 */

const SECRET = 'RT-SECRET-must-never-be-stored';
const ACCESS = [
  'h',
  btoa(JSON.stringify({ sub: 'user-1', email: 'a@example.test' })),
  's',
].join('.');

type Route = (url: string, init?: RequestInit) => Response | undefined;
let routes: Route[] = [];
const calls: Array<{ url: string; init?: RequestInit }> = [];

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function storedValues(): string[] {
  const out: string[] = [];
  for (const store of [localStorage, sessionStorage]) {
    for (let i = 0; i < store.length; i++) out.push(store.getItem(store.key(i)!) ?? '');
  }
  return out;
}

const holdsSecret = () => storedValues().some((v) => v.includes(SECRET));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  calls.length = 0;
  useAuthStore.getState().clearAuth();
  routes = [
    // Old code's Supabase refresh endpoint, so the old build gets far enough to store.
    (url) => (url.includes('/auth/v1/token') ? json(200, {
      access_token: ACCESS, refresh_token: SECRET, user: { id: 'user-1', email: 'a@example.test' },
    }) : undefined),
    (url) => (url.includes('/api/auth/session')
      ? json(200, { access_token: ACCESS, refresh_token: SECRET }) : undefined),
    (url) => (url.includes('/api/account/me') ? json(200, {
      id: 'user-1', email: 'a@example.test', display_name: 'Ada', tier: 'connected',
    }) : undefined),
    (url) => (url.includes('admin-status') ? json(200, { isAdmin: false, isSuperAdmin: false }) : undefined),
    (url) => (url.includes('/api/auth/login') ? json(200, {
      access_token: ACCESS, refresh_token: SECRET, expires_in: 3600,
      user: { id: 'user-1', email: 'a@example.test', tier: 'inform' },
    }) : undefined),
  ];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    for (const r of routes) {
      const res = r(url, init);
      if (res) return res;
    }
    return json(404, {});
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Civic Trivia never stores the refresh token (audit F6-04)', () => {
  it('restores a session from the cookie and leaves no refresh token in storage', async () => {
    // Positive control: the storage scan can see a planted value.
    localStorage.setItem('ev_refresh_token', SECRET);
    expect(holdsSecret()).toBe(true);

    render(<AuthInitializer><div>app</div></AuthInitializer>);

    await waitFor(() => expect(useAuthStore.getState().isAuthenticated).toBe(true));
    await waitFor(() => expect(useAuthStore.getState().tierResolved).toBe(true));
    const s = useAuthStore.getState();
    expect(s.accessToken).toBe(ACCESS);
    expect(s.user?.id).toBe('user-1');
    expect(s.tier).toBe('connected');
    expect(s.displayName).toBe('Ada');
    // The legacy copy is purged and nothing new is written.
    expect(holdsSecret()).toBe(false);
    expect(localStorage.getItem('ev_refresh_token')).toBeNull();
    // The session was asked of the cookie, with credentials.
    const session = calls.find((c) => c.url.includes('/api/auth/session'));
    expect(session?.init?.credentials).toBe('include');
  });

  it('restores a WorkOS session, whose reply carries no refresh token at all', async () => {
    routes.unshift((url) => (url.includes('/api/auth/session')
      ? json(200, { access_token: ACCESS }) : undefined));
    render(<AuthInitializer><div>app</div></AuthInitializer>);
    await waitFor(() => expect(useAuthStore.getState().isAuthenticated).toBe(true));
    expect(useAuthStore.getState().accessToken).toBe(ACCESS);
    expect(localStorage.getItem('ev_refresh_token')).toBeNull();
  });

  it('is signed out when the cookie gives no session', async () => {
    routes.unshift((url) => (url.includes('/api/auth/session') ? new Response(null, { status: 401 }) : undefined));
    render(<AuthInitializer><div>app</div></AuthInitializer>);
    await waitFor(() => expect(useAuthStore.getState().tierResolved).toBe(true));
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it('signs in with credentials so the server can set its cookie, and stores nothing', async () => {
    await authService.login({ email: 'a@example.test', password: 'pw' });
    const login = calls.find((c) => c.url.includes('/api/auth/login'));
    expect(login?.init?.credentials).toBe('include');
    expect(holdsSecret()).toBe(false);
  });

  it('on a 401, takes a new access token from the cookie, retries, and stores nothing', async () => {
    useAuthStore.getState().setAuth('stale', { id: 'user-1', email: 'a@example.test', tier: 'connected' },
      { tier: 'connected', displayName: 'Ada' });
    let first = true;
    routes.unshift((url, init) => {
      if (!url.endsWith('/api/thing')) return undefined;
      const auth = (init?.headers as Record<string, string>)?.Authorization;
      if (first) { first = false; return json(401, {}); }
      return auth === `Bearer ${ACCESS}` ? json(200, { ok: true }) : json(401, {});
    });
    await expect(apiRequest('/api/thing')).resolves.toEqual({ ok: true });
    const s = useAuthStore.getState();
    expect(s.accessToken).toBe(ACCESS);
    expect(s.displayName).toBe('Ada');      // the refresh keeps what was resolved
    expect(s.tier).toBe('connected');
    expect(holdsSecret()).toBe(false);
  });

  it('on a 401 while the session check is down, does NOT sign the visitor out', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      useAuthStore.getState().setAuth('stale', { id: 'user-1', email: 'a@example.test', tier: 'inform' });
      routes.unshift((url) => (url.includes('/api/auth/session') ? json(503, {}) : undefined));
      routes.unshift((url) => (url.endsWith('/api/thing') ? json(401, {}) : undefined));
      await expect(apiRequest('/api/thing')).rejects.toBeDefined();
      expect(useAuthStore.getState().isAuthenticated).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
