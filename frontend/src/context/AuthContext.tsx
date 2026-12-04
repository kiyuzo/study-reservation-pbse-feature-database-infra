import React, { createContext, useContext, useState, useEffect } from 'react';
import type { DemoPersona, Principal } from '../types';
import {
  setAuthToken,
  fetchDemoTokens,
  fetchCurrentPrincipal,
  setUnauthorizedHandler,
  signupUser,
  loginUser,
  type AccountUser,
  type AccountRole
} from '../api/client';

const STORAGE_KEY = 'studyres.auth';

interface AuthContextType {
  // Account-based auth
  user: AccountUser | null;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  signup: (name: string, email: string, password: string, role: AccountRole) => Promise<void>;

  // Existing demo / persona API (kept for Security & Audit demo pages)
  activePersonaKey: string;
  activePersona: DemoPersona | null;
  personas: Record<string, DemoPersona>;
  principal: Principal | null;
  tokenFingerprint: string;
  scopes: string[];
  selectPersona: (key: string) => Promise<void>;
  signOut: () => void;
  hasScope: (scope: string) => boolean;
  refreshPrincipal: () => Promise<void>;
  loading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/** Read the `scope` claim from a JWT without verifying it (server verifies). */
function scopesFromToken(token: string): string[] {
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return String(payload.scope || '').split(' ').filter(Boolean);
  } catch {
    return [];
  }
}

function fingerprint(token: string) {
  return `${token.slice(0, 8)}...${token.slice(-6)}`;
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [personas, setPersonas] = useState<Record<string, DemoPersona>>({});
  const [activePersonaKey, setActivePersonaKey] = useState<string>('unauthenticated');
  const [principal, setPrincipal] = useState<Principal | null>(null);
  const [tokenFingerprint, setTokenFingerprint] = useState<string>('');
  const [scopes, setScopes] = useState<string[]>([]);
  const [user, setUser] = useState<AccountUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const applyToken = (t: string | null) => {
    setToken(t);
    setAuthToken(t);
    setScopes(t ? scopesFromToken(t) : []);
    setTokenFingerprint(t ? fingerprint(t) : 'None (Unauthenticated)');
  };

  // Restore a saved session; also load demo personas for the demo pages.
  useEffect(() => {
    async function init() {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const { token: savedToken, user: savedUser } = JSON.parse(saved);
          if (savedToken && savedUser) {
            applyToken(savedToken);
            setUser(savedUser);
            setActivePersonaKey(savedUser.role);
            try {
              const me = await fetchCurrentPrincipal();
              if (me.authenticated !== false && me.principal) setPrincipal(me.principal);
            } catch {
              /* token rejected -> handled by unauthorized handler */
            }
          }
        }
        try {
          setPersonas(await fetchDemoTokens());
        } catch {
          /* demo tokens are optional */
        }
      } finally {
        setLoading(false);
      }
    }
    init();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const login = async (email: string, password: string) => {
    const { token: newToken, user: newUser } = await loginUser({ email, password });
    applyToken(newToken);
    setUser(newUser);
    setActivePersonaKey(newUser.role);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ token: newToken, user: newUser }));
    try {
      const me = await fetchCurrentPrincipal();
      if (me.authenticated !== false && me.principal) setPrincipal(me.principal);
    } catch {
      setPrincipal(null);
    }
  };

  const signup = async (name: string, email: string, password: string, role: AccountRole) => {
    await signupUser({ name, email, password, role });
    // Automatically sign the new user in.
    await login(email, password);
  };

  const signOut = () => {
    localStorage.removeItem(STORAGE_KEY);
    applyToken(null);
    setUser(null);
    setPrincipal(null);
    setActivePersonaKey('unauthenticated');
  };

  // Demo persona switching (used by Security demo page only)
  const selectPersona = async (key: string) => {
    setActivePersonaKey(key);
    if (key === 'unauthenticated') {
      applyToken(null);
      setPrincipal(null);
      return;
    }
    if (key === 'malformed') {
      setAuthToken('malformed.untrusted.token');
      setTokenFingerprint('malformed...token');
      setScopes([]);
      setPrincipal(null);
      return;
    }
    const target = personas[key];
    if (target && target.token) {
      applyToken(target.token);
      try {
        const me = await fetchCurrentPrincipal();
        setPrincipal(me.authenticated !== false && me.principal ? me.principal : null);
      } catch {
        setPrincipal(null);
      }
    }
  };

  useEffect(() => {
    setUnauthorizedHandler(() => {
      const returnTo = window.location.pathname + window.location.search;
      if (window.location.pathname.startsWith('/signin')) return;
      sessionStorage.setItem('authReturnPath', returnTo);
      signOut();
      window.location.href = `/signin?returnTo=${encodeURIComponent(returnTo)}`;
    });
    return () => setUnauthorizedHandler(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refreshPrincipal = async () => {
    try {
      const me = await fetchCurrentPrincipal();
      if (me.authenticated !== false && me.principal) {
        setPrincipal(me.principal);
        setScopes(me.principal.scopes);
      } else {
        setPrincipal(null);
      }
    } catch {
      setPrincipal(null);
    }
  };

  const hasScope = (scope: string): boolean => {
    if (scopes.includes('admin:manage')) return true;
    return scopes.includes(scope);
  };

  const activePersona = personas[activePersonaKey] || null;

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: Boolean(token && user),
        login,
        signup,
        activePersonaKey,
        activePersona,
        personas,
        principal,
        tokenFingerprint,
        scopes,
        selectPersona,
        signOut,
        hasScope,
        refreshPrincipal,
        loading
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
