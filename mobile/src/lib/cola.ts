// Cola de cargas: todo se guarda primero en el celular y después se sube.
// Así la app funciona igual con o sin señal.
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { Directory, File, Paths } from 'expo-file-system';
import { useEffect, useState } from 'react';
import type { Distancia, Estado, Tipo } from '../shared';
import { mensajeError, supabase } from './supabase';

export interface CargaLocal {
  client_id: string;
  repartidor_id: string;
  codigo: string | null;
  direccion: string;
  localidad: string;
  partido: string;
  tipo: Tipo;
  distancia: Distancia;
  distancia_cambiada: boolean;
  estado: Estado;
  fecha_retiro: string;
  fecha_entrega: string | null;
  nota: string;
  foto_local: string | null;
  /** huella (md5) de la foto original, para detectar la misma foto dos veces */
  foto_hash?: string | null;
  por_asignar?: boolean;
  creado_en: string;
  error?: string;
}

const CLAVE = 'cola-cargas';
let cola: CargaLocal[] = [];
let cargada = false;
let sincronizando = false;
const oyentes = new Set<() => void>();

function avisar() {
  oyentes.forEach((f) => f());
}

async function asegurarCargada() {
  if (cargada) return;
  const texto = await AsyncStorage.getItem(CLAVE);
  cola = texto ? (JSON.parse(texto) as CargaLocal[]) : [];
  cargada = true;
}

async function guardar() {
  await AsyncStorage.setItem(CLAVE, JSON.stringify(cola));
  avisar();
}

function carpetaFotos(): Directory {
  const dir = new Directory(Paths.document, 'pendientes');
  if (!dir.exists) dir.create({ intermediates: true });
  return dir;
}

/** Copia la foto a una carpeta propia de la app para que no se pierda hasta subirla. */
export async function guardarFotoLocal(uri: string, clientId: string): Promise<string> {
  const destino = new File(carpetaFotos(), `${clientId}.jpg`);
  if (destino.exists) destino.delete();
  await new File(uri).copy(destino);
  return destino.uri;
}

export async function agregarACola(cargas: CargaLocal[]): Promise<void> {
  await asegurarCargada();
  cola = [...cola, ...cargas];
  await guardar();
  sincronizar();
}

export async function descartarDeCola(clientId: string): Promise<void> {
  await asegurarCargada();
  const item = cola.find((c) => c.client_id === clientId);
  if (item?.foto_local) {
    try {
      new File(item.foto_local).delete();
    } catch {
      // ya no estaba
    }
  }
  cola = cola.filter((c) => c.client_id !== clientId);
  await guardar();
}

export async function leerCola(): Promise<CargaLocal[]> {
  await asegurarCargada();
  return cola;
}

async function subirUna(c: CargaLocal): Promise<void> {
  let foto_path: string | null = null;
  if (c.foto_local) {
    const archivo = new File(c.foto_local);
    if (archivo.exists) {
      const bytes = await archivo.bytes();
      // La foto va a la carpeta de quien la sube (si el admin carga para otro, va a la del admin).
      const uid = (await supabase.auth.getSession()).data.session?.user.id ?? c.repartidor_id;
      foto_path = `${uid}/${c.client_id}.jpg`;
      const { error } = await supabase.storage
        .from('etiquetas')
        .upload(foto_path, bytes.buffer as ArrayBuffer, { contentType: 'image/jpeg', upsert: true });
      if (error) throw error;
    }
  }
  const { foto_local: _f, error: _e, ...fila } = c;
  let { error } = await supabase.from('cargas').upsert({ ...fila, foto_path }, { onConflict: 'client_id', ignoreDuplicates: true });
  if (error && /foto_hash/.test(error.message ?? '')) {
    // La base todavía no tiene la columna de la huella (falta correr 005): se sube sin ella.
    const { foto_hash: _h, ...sinHuella } = fila;
    ({ error } = await supabase.from('cargas').upsert({ ...sinHuella, foto_path }, { onConflict: 'client_id', ignoreDuplicates: true }));
  }
  if (error && /por_asignar/.test(error.message ?? '')) throw new Error('Falta correr la migración 007 en Supabase para cargar envíos sin asignar.');
  if (error) throw error;
  if (c.foto_local) {
    try {
      new File(c.foto_local).delete();
    } catch {
      // no pasa nada
    }
  }
}

/** Sube todo lo pendiente. Si no hay señal, no hace nada y lo intenta después. */
export async function sincronizar(): Promise<void> {
  await asegurarCargada();
  if (sincronizando || cola.length === 0) return;
  const red = await NetInfo.fetch();
  if (red.isConnected === false) return;
  sincronizando = true;
  avisar();
  try {
    for (const item of [...cola]) {
      try {
        await subirUna(item);
        cola = cola.filter((c) => c.client_id !== item.client_id);
      } catch (e) {
        const msg = mensajeError(e);
        const esRed = /conexión|network|fetch/i.test(msg);
        if (esRed) break; // se cortó la señal: seguimos después
        cola = cola.map((c) => (c.client_id === item.client_id ? { ...c, error: msg } : c));
      }
      await guardar();
    }
  } finally {
    sincronizando = false;
    avisar();
  }
}

// Cuando vuelve la señal, sube lo pendiente.
NetInfo.addEventListener((estado) => {
  if (estado.isConnected) sincronizar();
});

export function useCola() {
  const [items, setItems] = useState<CargaLocal[]>(cola);
  const [subiendo, setSubiendo] = useState(sincronizando);
  const [conSenal, setConSenal] = useState(true);
  useEffect(() => {
    const actualizar = () => {
      setItems([...cola]);
      setSubiendo(sincronizando);
    };
    oyentes.add(actualizar);
    asegurarCargada().then(actualizar);
    const quitar = NetInfo.addEventListener((e) => setConSenal(e.isConnected !== false));
    return () => {
      oyentes.delete(actualizar);
      quitar();
    };
  }, []);
  return { items, subiendo, conSenal, sincronizar };
}

/** Avisa a las pantallas cuando terminó de subir algo (para recargar los datos del servidor). */
export function useAlSincronizar(fn: () => void) {
  useEffect(() => {
    let antes = cola.length;
    const f = () => {
      if (!sincronizando && cola.length < antes) fn();
      antes = cola.length;
    };
    oyentes.add(f);
    return () => {
      oyentes.delete(f);
    };
  }, [fn]);
}
