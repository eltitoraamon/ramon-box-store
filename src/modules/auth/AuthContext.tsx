import type { Session, User } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { getSupabaseClient, isSupabaseConfigured } from '../../lib/supabase';
import type { Database } from '../../types/database';

export type PerfilUsuario = Database['public']['Tables']['perfis_usuario']['Row'];

interface AuthContextValue {
  configured: boolean;
  loading: boolean;
  session: Session | null;
  user: User | null;
  perfil: PerfilUsuario | null;
  perfilError: string | null;
  refreshPerfil: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function clearLocalSupabaseAuthTokens() {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith('sb-') && key.includes('auth-token')) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignora caso localStorage não esteja acessível
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [session, setSession] = useState<Session | null>(null);
  const [perfil, setPerfil] = useState<PerfilUsuario | null>(null);
  const [perfilError, setPerfilError] = useState<string | null>(null);

  const loadPerfil = useCallback(async (userId: string) => {
    setPerfilError(null);
    try {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('perfis_usuario')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (error) {
        setPerfil(null);
        setPerfilError('Não foi possível carregar seu perfil. Tente novamente.');
        return;
      }

      if (!data) {
        setPerfil(null);
        setPerfilError('Seu usuário ainda não está vinculado a uma loja ativa.');
        return;
      }

      setPerfil(data);
    } catch {
      setPerfil(null);
      setPerfilError('Erro de conexão ao consultar seu perfil.');
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    const supabase = getSupabaseClient();
    let mounted = true;

    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (!mounted) return;
        setSession(data.session);
        if (data.session?.user) {
          await loadPerfil(data.session.user.id);
        }
      })
      .catch(() => {
        if (!mounted) return;
        setSession(null);
      })
      .finally(() => {
        if (mounted) {
          setLoading(false);
        }
      });

    const { data: subscription } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        setSession(nextSession);
        if (nextSession?.user) {
          void loadPerfil(nextSession.user.id);
        } else {
          setPerfil(null);
          setPerfilError(null);
        }
      }
    );

    return () => {
      mounted = false;
      subscription.subscription.unsubscribe();
    };
  }, [loadPerfil]);

  const refreshPerfil = useCallback(async () => {
    if (session?.user) {
      await loadPerfil(session.user.id);
    }
  }, [session, loadPerfil]);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!isSupabaseConfigured) {
      return {
        error: 'Ambiente não configurado. Preencha o arquivo .env com as credenciais públicas do Supabase.',
      };
    }

    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        // Mensagem amigável sem expor detalhes técnicos de autenticação
        return { error: 'E-mail ou senha inválidos. Verifique os dados e tente novamente.' };
      }

      return { error: null };
    } catch {
      return { error: 'Não foi possível conectar ao servidor. Verifique sua internet.' };
    }
  }, []);

  const signOut = useCallback(async () => {
    try {
      if (isSupabaseConfigured) {
        const supabase = getSupabaseClient();
        await supabase.auth.signOut({ scope: 'local' });
      }
    } catch {
      // Mesmo se houver falha na chamada, garante a limpeza local abaixo
    } finally {
      clearLocalSupabaseAuthTokens();
      setSession(null);
      setPerfil(null);
      setPerfilError(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        configured: isSupabaseConfigured,
        loading,
        session,
        user: session?.user ?? null,
        perfil,
        perfilError,
        refreshPerfil,
        signIn,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth deve ser utilizado dentro de AuthProvider.');
  }
  return ctx;
}