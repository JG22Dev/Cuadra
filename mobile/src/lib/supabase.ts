import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const clave = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

export const configurado = Boolean(url && clave);

export const supabase = createClient(url || 'https://falta-configurar.supabase.co', clave || 'falta', {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// Renueva la sesión solo mientras la app está abierta.
AppState.addEventListener('change', (estado) => {
  if (estado === 'active') supabase.auth.startAutoRefresh();
  else supabase.auth.stopAutoRefresh();
});

/** Traduce los errores más comunes al castellano. */
export function mensajeError(e: unknown): string {
  const msg = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e);
  if (/invalid login credentials/i.test(msg)) return 'Usuario o contraseña incorrectos';
  if (/network request failed|fetch failed|failed to fetch/i.test(msg)) return 'Sin conexión. Probá de nuevo cuando tengas señal.';
  if (/banned/i.test(msg)) return 'Tu usuario está desactivado. Hablá con el admin.';
  if (/password should be at least/i.test(msg)) return 'La contraseña debe tener al menos 6 caracteres';
  if (/same.*password|different from the old/i.test(msg)) return 'La contraseña nueva tiene que ser distinta de la anterior';
  if (/cargas_codigo_unico|duplicate key/i.test(msg)) return 'Ese paquete ya estaba cargado';
  return msg;
}
