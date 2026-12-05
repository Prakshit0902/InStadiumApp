import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

/**
 * Email + password sign-in against the app's own backend (accounts live in the
 * User table of the app database). The session token is kept in SecureStore and
 * sent as "Authorization: Bearer <token>".
 */

type AuthUser = {
  id: string | null;
  sub: string | null;
  email: string | null;
  name: string | null;
  imageUrl: string | null;
  visitCount: number;
  claims: Record<string, unknown> | null;
};

type ProfileUpdateInput = {
  name?: string;
  email?: string;
  imageUrl?: string;
};

type AuthActionResult = {
  ok: boolean;
  message?: string;
};

type AuthContextValue = {
  initialized: boolean;
  isAuthenticated: boolean;
  token: string | null;
  user: AuthUser | null;
  signIn: (email: string, password: string) => Promise<AuthActionResult>;
  signUp: (name: string, email: string, password: string) => Promise<AuthActionResult>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<AuthActionResult>;
  updateProfile: (updates: ProfileUpdateInput) => Promise<AuthActionResult>;
  recordVisit: (stadiumId: string) => Promise<AuthActionResult>;
  /** The current session token, or null when signed out */
  getToken: () => Promise<string | null>;
};

const AuthContext = createContext<AuthContextValue | null>(null);
const TOKEN_KEY = 'instadium_session_token';

function getApiBaseUrl() {
  const base = process.env.EXPO_PUBLIC_API_BASE_URL;
  return base ? base.replace(/\/$/, '') : '';
}

type ApiUser = { id: string; email: string | null; name: string | null; imageUrl: string | null; visitCount?: number };

function toAuthUser(user: ApiUser): AuthUser {
  return {
    id: user.id,
    sub: user.id,
    email: user.email,
    name: user.name,
    imageUrl: user.imageUrl,
    visitCount: user.visitCount ?? 0,
    claims: null,
  };
}

type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; message: string };

/** Calls the backend and returns its JSON, or an error message that can be shown to the user */
async function api<T>(path: string, init: RequestInit = {}, token?: string | null): Promise<ApiResult<T>> {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) return { ok: false, status: 0, message: 'Missing EXPO_PUBLIC_API_BASE_URL in app env.' };
  try {
    const response = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init.headers ?? {}),
      },
    });
    const body = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
    if (!response.ok || !body) {
      return { ok: false, status: response.status, message: body?.error || `Request failed (${response.status}).` };
    }
    return { ok: true, data: body };
  } catch {
    return { ok: false, status: 0, message: 'Could not reach the server. Check your internet connection and try again.' };
  }
}

async function readStoredToken() {
  try {
    return await SecureStore.getItemAsync(TOKEN_KEY);
  } catch {
    return null;
  }
}

async function storeToken(value: string | null) {
  try {
    if (value) await SecureStore.setItemAsync(TOKEN_KEY, value);
    else await SecureStore.deleteItemAsync(TOKEN_KEY);
  } catch {
    // SecureStore can be unavailable (e.g. web); the session then lasts until the app closes
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [initialized, setInitialized] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const tokenRef = useRef<string | null>(null);

  const applySession = useCallback(async (nextToken: string | null, user: ApiUser | null) => {
    tokenRef.current = nextToken;
    setToken(nextToken);
    setCurrentUser(user ? toAuthUser(user) : null);
    await storeToken(nextToken);
  }, []);

  const refreshWith = useCallback(
    async (sessionToken: string | null): Promise<AuthActionResult> => {
      if (!sessionToken) return { ok: false, message: 'Please sign in first.' };
      const result = await api<{ user: ApiUser }>('/api/auth/me', { method: 'GET' }, sessionToken);
      if (!result.ok) {
        // Only an invalid or expired session signs the user out; network errors keep it
        if (result.status === 401) await applySession(null, null);
        return { ok: false, message: result.message };
      }
      setCurrentUser(toAuthUser(result.data.user));
      return { ok: true };
    },
    [applySession]
  );

  const refreshProfile = useCallback(() => refreshWith(tokenRef.current), [refreshWith]);

  // Restore the saved session on launch
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const saved = await readStoredToken();
      if (saved && !cancelled) {
        tokenRef.current = saved;
        setToken(saved);
        await refreshWith(saved);
      }
      if (!cancelled) setInitialized(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshWith]);

  const signIn = useCallback(
    async (email: string, password: string): Promise<AuthActionResult> => {
      const result = await api<{ token: string; user: ApiUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      if (!result.ok) return { ok: false, message: result.message };
      await applySession(result.data.token, result.data.user);
      return { ok: true };
    },
    [applySession]
  );

  const signUp = useCallback(
    async (name: string, email: string, password: string): Promise<AuthActionResult> => {
      const result = await api<{ token: string; user: ApiUser }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name, email, password }),
      });
      if (!result.ok) return { ok: false, message: result.message };
      await applySession(result.data.token, result.data.user);
      return { ok: true, message: 'Account created. You are signed in.' };
    },
    [applySession]
  );

  const signOut = useCallback(async () => {
    await applySession(null, null);
  }, [applySession]);

  const updateProfile = useCallback(async (updates: ProfileUpdateInput): Promise<AuthActionResult> => {
    if (!tokenRef.current) return { ok: false, message: 'Please sign in first.' };
    const body: Record<string, string> = {};
    if (updates.name !== undefined) body.name = updates.name.trim();
    if (updates.email !== undefined && updates.email.trim()) body.email = updates.email.trim();
    if (updates.imageUrl !== undefined) body.imageUrl = updates.imageUrl.trim();

    const result = await api<{ user: ApiUser }>('/api/auth/me', { method: 'PATCH', body: JSON.stringify(body) }, tokenRef.current);
    if (!result.ok) return { ok: false, message: result.message };
    setCurrentUser(toAuthUser(result.data.user));
    return { ok: true, message: 'Profile updated.' };
  }, []);

  const recordVisit = useCallback(
    async (stadiumId: string): Promise<AuthActionResult> => {
      if (!tokenRef.current) return { ok: false, message: 'Authentication required' };
      const result = await api('/api/visits', { method: 'POST', body: JSON.stringify({ stadiumId }) }, tokenRef.current);
      if (!result.ok) return { ok: false, message: result.message || 'Failed to record visit' };
      await refreshProfile();
      return { ok: true };
    },
    [refreshProfile]
  );

  const getToken = useCallback(async () => tokenRef.current, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      initialized,
      isAuthenticated: Boolean(token),
      token,
      user: currentUser,
      signIn,
      signUp,
      signOut,
      refreshProfile,
      updateProfile,
      recordVisit,
      getToken,
    }),
    [currentUser, getToken, initialized, recordVisit, refreshProfile, signIn, signOut, signUp, token, updateProfile]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export { AuthContext };
