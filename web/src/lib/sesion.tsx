import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { emailDeUsuario, type Perfil } from '../shared';
import { supabase } from './supabase';

interface ValorSesion {
  cargando: boolean;
  sesion: Session | null;
  perfil: Perfil | null;
  entrar: (usuario: string, password: string) => Promise<void>;
  salir: () => Promise<void>;
}

const Contexto = createContext<ValorSesion | null>(null);

export function ProveedorSesion({ children }: { children: ReactNode }) {
  const [cargando, setCargando] = useState(true);
  const [sesion, setSesion] = useState<Session | null>(null);
  const [perfil, setPerfil] = useState<Perfil | null>(null);

  useEffect(() => {
    const cargarPerfil = async (s: Session | null) => {
      if (!s) return setPerfil(null);
      const { data } = await supabase.from('perfiles').select('*').eq('id', s.user.id).maybeSingle();
      setPerfil((data as Perfil) ?? null);
    };
    supabase.auth.getSession().then(async ({ data }) => {
      setSesion(data.session);
      await cargarPerfil(data.session);
      setCargando(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => {
      setSesion(s);
      // fuera del callback para no trabar el cliente de Supabase
      setTimeout(() => cargarPerfil(s), 0);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const entrar = useCallback(async (usuario: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email: emailDeUsuario(usuario), password });
    if (error) throw error;
  }, []);

  const salir = useCallback(async () => {
    await supabase.auth.signOut();
  }, []);

  return <Contexto.Provider value={{ cargando, sesion, perfil, entrar, salir }}>{children}</Contexto.Provider>;
}

export function useSesion(): ValorSesion {
  const v = useContext(Contexto);
  if (!v) throw new Error('useSesion fuera del proveedor');
  return v;
}
