// Huella de una foto: sirve para darse cuenta si se elige la misma foto dos veces
// (por ejemplo, la misma etiqueta elegida otra vez desde la galería).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { File } from 'expo-file-system';
import { supabase } from './supabase';

const CLAVE = 'fotos-vistas';
const DIAS = 60;

export interface FotoVista {
  fecha: string; // ISO
  direccion: string;
}

/** md5 del archivo original. Si no se puede calcular, devuelve null (no frena nada). */
export async function huellaDe(uri: string): Promise<string | null> {
  try {
    return (await new File(uri).digest('MD5')) || null;
  } catch {
    return null;
  }
}

async function leer(): Promise<Record<string, FotoVista>> {
  try {
    return JSON.parse((await AsyncStorage.getItem(CLAVE)) ?? '{}');
  } catch {
    return {};
  }
}

/** Anota las fotos que ya se guardaron (se olvidan a los 60 días). */
export async function recordarFotos(fotos: { hash: string | null | undefined; direccion: string }[]): Promise<void> {
  const vistas = await leer();
  const limite = Date.now() - DIAS * 86400000;
  for (const [h, v] of Object.entries(vistas)) if (Date.parse(v.fecha) < limite) delete vistas[h];
  const ahora = new Date().toISOString();
  for (const f of fotos) if (f.hash) vistas[f.hash] = { fecha: ahora, direccion: f.direccion };
  await AsyncStorage.setItem(CLAVE, JSON.stringify(vistas)).catch(() => undefined);
}

/** Devuelve las huellas que ya se cargaron antes (en este celular o en el servidor). */
export async function fotosYaCargadas(repartidorId: string, hashes: string[]): Promise<Map<string, FotoVista>> {
  const res = new Map<string, FotoVista>();
  if (hashes.length === 0) return res;
  const vistas = await leer();
  for (const h of hashes) if (vistas[h]) res.set(h, vistas[h]);
  try {
    const faltan = hashes.filter((h) => !res.has(h));
    if (faltan.length) {
      const { data } = await supabase
        .from('cargas')
        .select('foto_hash, direccion, creado_en')
        .eq('repartidor_id', repartidorId)
        .in('foto_hash', faltan);
      for (const c of (data as { foto_hash: string; direccion: string; creado_en: string }[] | null) ?? []) {
        res.set(c.foto_hash, { fecha: c.creado_en, direccion: c.direccion });
      }
    }
  } catch {
    // sin señal o sin la columna todavía: alcanza con lo del celular
  }
  return res;
}
