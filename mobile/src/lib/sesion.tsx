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
  recargarPerfil: () => Promise<void>;
}

const Contexto = createContext<ValorSesion | null>(null);

export function ProveedorSesion({ children }: { children: ReactNode }) {
  const [cargando, setCargando] = useState(true);
  const [sesion, setSesion] = useState<Session | null>(null);
  const [perfil, setPerfil] = useState<Perfil | null>(null);

  const cargarPerfil = useCallback(async (s: Session | null) => {
    if (!s) {
      setPerfil(null);
      return;
    }
    const { data } = await supabase.from('perfiles').select('*').eq('id', s.user.id).maybeSingle();
    if (data) setPerfil(data as Perfil);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSesion(data.session);
      await cargarPerfil(data.session);
      setCargando(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_evento, s) => {
      setSesion(s);
      cargarPerfil(s);
    });
    return () => data.subscription.unsubscribe();
  }, [cargarPerfil]);

  const entrar = useCallback(async (usuario: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email: emailDeUsuario(usuario), password });
    if (error) throw error;
  }, []);

  const salir = useCallback(async () => {
    await supabase.auth.signOut();
    setPerfil(null);
  }, []);

  const recargarPerfil = useCallback(() => cargarPerfil(sesion), [cargarPerfil, sesion]);

  return (
    <Contexto.Provider value={{ cargando, sesion, perfil, entrar, salir, recargarPerfil }}>{children}</Contexto.Provider>
  );
}

export function useSesion(): ValorSesion {
  const v = useContext(Contexto);
  if (!v) throw new Error('useSesion fuera del proveedor');
  return v;
}
