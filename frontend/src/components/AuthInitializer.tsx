import { useEffect } from 'react';
import { useAuthStore } from '../store/authStore';
import { purgeLegacyRefreshToken, restoreSession } from '../services/accountsApi';
import { API_URL, apiRequest } from '../services/api';

interface AuthInitializerProps {
  children: React.ReactNode;
}

export function AuthInitializer({ children }: AuthInitializerProps) {
  const { setAuth, clearAuth, setLoading, isLoading } = useAuthStore();

  useEffect(() => {
    const initializeAuth = async () => {
      // ⚠ Audit F6-04: the refresh token is no longer kept in localStorage.
      // Remove any copy an older build stored, then restore the session from
      // the accounts API's httpOnly cookie, which no script can read.
      purgeLegacyRefreshToken();

      // A 150ms delay before showing the spinner prevents a flash for fast checks.
      setLoading(false);
      const spinnerTimer = setTimeout(() => setLoading(true), 150);

      const signedOut = () => {
        clearAuth();
        useAuthStore.getState().setTierResolved(true);
        setLoading(false);
      };

      try {
        const restored = await restoreSession();
        clearTimeout(spinnerTimer);
        if (!restored) {
          signedOut();
          return;
        }

        const { access_token, user, profile } = restored;
        setAuth(access_token, user, profile
          ? { tier: profile.tier, displayName: profile.display_name }
          : undefined);

        // Admin status, deferred so AdminGuard never sees stale state.
        try {
          const res = await fetch(`${API_URL}/api/users/profile/admin-status`, {
            headers: { Authorization: `Bearer ${access_token}` },
          });
          const { isAdmin, isSuperAdmin } = res.ok
            ? ((await res.json()) as { isAdmin: boolean; isSuperAdmin: boolean })
            : { isAdmin: false, isSuperAdmin: false };
          useAuthStore.getState().setAdminStatus(isAdmin, isSuperAdmin);
        } catch {
          // Non-critical — the session is still valid.
        } finally {
          useAuthStore.getState().setTierResolved(true);
          setLoading(false);
        }
      } catch {
        clearTimeout(spinnerTimer);
        signedOut();
      }
    };

    initializeAuth();
  }, [setAuth, clearAuth, setLoading]);

  // Cross-app logout sync — Bearer heartbeat.
  // Logging out of any EV app revokes the session server-side: ev-accounts
  // calls Supabase signOut(scope:'global') and records the logout time so
  // requireAuth rejects the token immediately. CTC authenticates with a Bearer
  // token (no shared cookie), so it detects that by periodically calling a
  // lightweight authenticated endpoint. apiRequest refreshes on a 401 and, when
  // the refresh token is also revoked, calls clearAuth itself — so a global
  // logout elsewhere logs this tab out within one interval. Transient errors
  // (5xx, offline) never clear auth; only a failed refresh does.
  const { isAuthenticated } = useAuthStore();
  useEffect(() => {
    if (!isAuthenticated) return;

    const poll = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        await apiRequest('/api/users/profile/identity');
      } catch {
        // Non-fatal: a revoked session already triggered clearAuth inside
        // apiRequest; anything else is transient and must not log the user out.
      }
    };

    const id = setInterval(poll, 60_000);
    return () => clearInterval(id);
  }, [isAuthenticated]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-4 border-gray-200 border-t-teal-600"></div>
          <p className="mt-4 text-gray-600">Loading...</p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
