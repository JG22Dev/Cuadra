import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL ?? '';
const clave = import.meta.env.VITE_SUPABASE_ANON_KEY ?? '';

export const configurado = Boolean(url && clave);
export const supabase = createClient(url || 'https://falta-configurar.supabase.co', clave || 'falta');

export function mensajeError(e: unknown): string {
  const msg =
    e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e);
  if (/invalid login credentials/i.test(msg)) return 'Usuario o contraseña incorrectos';
  if (/failed to fetch|network/i.test(msg)) return 'Sin conexión. Probá de nuevo.';
  if (/duplicate key|already exists/i.test(msg)) return 'Eso ya estaba cargado';
  return msg;
}

/** Llama a la función del servidor que maneja usuarios (crear, contraseña, activar). */
export async function adminUsuarios(cuerpo: Record<string, string>): Promise<void> {
  const { data, error } = await supabase.functions.invoke('admin-usuarios', { body: cuerpo });
  if (error) {
    // el mensaje útil viene en el cuerpo de la respuesta
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      const r = await ctx.json().catch(() => null);
      if (r?.error) throw new Error(r.error);
    }
    throw error;
  }
  if (data?.error) throw new Error(data.error);
}
