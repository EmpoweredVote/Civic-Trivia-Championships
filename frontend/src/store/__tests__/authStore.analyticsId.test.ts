import { describe, it, expect, vi, beforeEach } from 'vitest';

// PostHog identify() gets /api/account/me analytics_id, never the account id
// (ev-cto P10-02, decided 2026-12-04).

const identify = vi.fn();
vi.mock('@empoweredvote/analytics', () => ({ identify: (...a: unknown[]) => identify(...a), reset: vi.fn() }));
vi.mock('../../services/accountsApi', () => ({ purgeLegacyRefreshToken: vi.fn() }));

import { useAuthStore } from '../authStore';

const ACCOUNT = '3f2b9c1e-8d4a-4f6b-9a2e-1c7d5e0f9b31';
const ANALYTICS = '0a1b2c3d4e5f60718293a4b5c6d7e8f9';

describe('authStore identify', () => {
  beforeEach(() => {
    identify.mockClear();
    useAuthStore.getState().clearAuth();
  });

  it('identifies with analyticsId, never the account id', () => {
    useAuthStore.getState().setAuth('t', { id: ACCOUNT, email: 'x@example.test', tier: 'connected', analyticsId: ANALYTICS });
    expect(identify).toHaveBeenCalledWith(ANALYTICS);
    expect(identify).not.toHaveBeenCalledWith(ACCOUNT);
  });

  it('does not identify when there is no analyticsId', () => {
    useAuthStore.getState().setAuth('t', { id: ACCOUNT, email: 'x@example.test', tier: 'connected' });
    expect(identify).not.toHaveBeenCalled();
  });

  it('identifies after interactive login once the profile arrives', () => {
    useAuthStore.getState().setAuth('t', { id: ACCOUNT, email: 'x@example.test', tier: 'connected' });
    useAuthStore.getState().setAnalyticsId(ANALYTICS);
    expect(identify).toHaveBeenCalledWith(ANALYTICS);
    expect(useAuthStore.getState().user?.analyticsId).toBe(ANALYTICS);
  });
});
