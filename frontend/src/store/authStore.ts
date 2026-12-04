import { create } from 'zustand';
import { identify, reset } from '@empoweredvote/analytics';
import type { AccountsUser, Tier } from '../types/auth';
import { purgeLegacyRefreshToken } from '../services/accountsApi';

interface AuthStore {
  accessToken: string | null;
  user: AccountsUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  tier: Tier | null;
  tierResolved: boolean;
  displayName: string | null;
  timerMultiplier: number;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  setAuth: (token: string, user: AccountsUser, extras?: { tier?: Tier; displayName?: string }) => void;
  clearAuth: () => void;
  setLoading: (loading: boolean) => void;
  setTimerMultiplier: (multiplier: number) => void;
  setDisplayName: (name: string) => void;
  setTier: (tier: Tier) => void;
  setTierResolved: (resolved: boolean) => void;
  setAdminStatus: (isAdmin: boolean, isSuperAdmin: boolean) => void;
  setAnalyticsId: (analyticsId: string | null | undefined) => void;
}

export const useAuthStore = create<AuthStore>((set) => ({
  accessToken: null,
  user: null,
  isAuthenticated: false,
  isLoading: true,
  tier: null,
  tierResolved: false,
  displayName: null,
  timerMultiplier: 1.0,
  isAdmin: false,
  isSuperAdmin: false,

  setAuth: (token: string, user: AccountsUser, extras?: { tier?: Tier; displayName?: string }) => {
    // Stitch this person across every EV app with analyticsId, never the
    // account id (ev-cto P10-02). Covers every login path that carries the
    // profile (silent restore, token refresh); interactive login reads the
    // profile afterwards and calls setAnalyticsId. No analyticsId = no identify.
    if (user.analyticsId) {
      identify(user.analyticsId);
    }
    set({
      accessToken: token,
      user,
      isAuthenticated: true,
      isLoading: false,
      tier: extras?.tier ?? user.tier ?? null,
      tierResolved: true,
      displayName: extras?.displayName ?? null,
    });
  },

  clearAuth: () => {
    // No refresh token is stored any more (audit F6-04); this only clears one
    // an older build may have left behind.
    purgeLegacyRefreshToken();
    // Drop the PostHog identity so a shared device doesn't blend two people.
    // Covers every logout path (explicit logout, refresh failure, cross-app sync).
    reset();
    set({
      accessToken: null,
      user: null,
      isAuthenticated: false,
      isLoading: false,
      tier: null,
      tierResolved: false,
      displayName: null,
      timerMultiplier: 1.0,
      isAdmin: false,
      isSuperAdmin: false,
    });
  },

  setAnalyticsId: (analyticsId) => {
    if (!analyticsId) return;
    identify(analyticsId);
    set((state) => (state.user ? { user: { ...state.user, analyticsId } } : {}));
  },

  setLoading: (loading: boolean) =>
    set({
      isLoading: loading,
    }),

  setTimerMultiplier: (multiplier: number) =>
    set({
      timerMultiplier: multiplier,
    }),

  setDisplayName: (name: string) =>
    set({
      displayName: name,
    }),

  setTier: (tier: Tier) =>
    set({
      tier,
    }),

  setTierResolved: (resolved: boolean) =>
    set({
      tierResolved: resolved,
    }),

  setAdminStatus: (isAdmin: boolean, isSuperAdmin: boolean) =>
    set({ isAdmin, isSuperAdmin }),
}));
