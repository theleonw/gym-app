import type { Session } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { authRepo } from '@/data/repositories/auth.repo';
import { startSyncEngine } from '@/data/offline/sync-engine';

interface AuthState {
  session: Session | null;
  loading: boolean;
}

const AuthContext = createContext<AuthState>({ session: null, loading: true });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ session: null, loading: true });
  const qc = useQueryClient();

  useEffect(() => {
    let mounted = true;
    void authRepo.getSession().then((session) => mounted && setState({ session, loading: false }));
    const off = authRepo.onChange((session) => {
      setState((prev) => {
        if (prev.session?.user.id !== session?.user.id) qc.clear();
        return { session, loading: false };
      });
    });
    return () => {
      mounted = false;
      off();
    };
  }, [qc]);

  useEffect(() => {
    if (!state.session) return undefined;
    return startSyncEngine();
  }, [state.session]);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
