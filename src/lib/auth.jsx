import { createContext, useContext, useEffect, useState } from 'react';
import { supabase } from './supabase';

const AuthContext = createContext({ user: null, username: null, loading: true });

export function AuthProvider({ children }) {
  const [state, setState] = useState({ user: null, username: null, loading: true });

  useEffect(() => {
    let current = null;

    async function apply(session) {
      const user = session?.user ?? null;
      current = user?.id ?? null;
      let username = user?.user_metadata?.username ?? null;
      if (user) {
        const { data } = await supabase.from('profiles').select('username').eq('id', user.id).maybeSingle();
        if (current !== user.id) return;
        username = data?.username ?? username ?? user.email?.split('@')[0];
      }
      setState({ user, username, loading: false });
    }

    supabase.auth.getSession().then(({ data }) => apply(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      // Diferido: no se debe llamar a Supabase dentro del propio callback.
      setTimeout(() => apply(session), 0);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
