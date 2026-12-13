import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Adelanto, Carga, Colecta, Localidad, Pago, Tarifas } from '../shared';
import { supabase } from './supabase';

const CLAVE_ZONAS = 'zonas-cache';

/** Zonas (localidades con corto/largo). Se guardan en el celular para usarlas sin señal. */
export async function traerLocalidades(): Promise<Localidad[]> {
  try {
    const { data, error } = await supabase.from('localidades').select('*').order('partido').order('nombre');
    if (error) throw error;
    await AsyncStorage.setItem(CLAVE_ZONAS, JSON.stringify(data));
    return data as Localidad[];
  } catch {
    const guardado = await AsyncStorage.getItem(CLAVE_ZONAS);
    return guardado ? (JSON.parse(guardado) as Localidad[]) : [];
  }
}

export async function cargasEntre(repartidorId: string, desde: string, hasta: string): Promise<Carga[]> {
  const { data, error } = await supabase
    .from('cargas')
    .select('*')
    .eq('repartidor_id', repartidorId)
    .gte('fecha_retiro', desde)
    .lte('fecha_retiro', hasta)
    .order('creado_en', { ascending: false });
  if (error) throw error;
  return (data as Carga[]).filter((c) => !c.por_asignar);
}

/** Paquetes que siguen sin entregar (de cualquier fecha). */
export async function cargasPendientes(repartidorId: string): Promise<Carga[]> {
  const { data, error } = await supabase
    .from('cargas')
    .select('*')
    .eq('repartidor_id', repartidorId)
    .in('estado', ['ausente', 'pendiente', 'rechazado'])
    .order('fecha_retiro', { ascending: true });
  if (error) throw error;
  return (data as Carga[]).filter((c) => !c.por_asignar);
}

/** Cargas con el mismo código (cualquier fecha) o del mismo día, para avisar de repetidos. */
export async function cargasParaComparar(repartidorId: string, codigo: string | null, fecha: string): Promise<Carga[]> {
  const delDia = supabase.from('cargas').select('*').eq('repartidor_id', repartidorId).eq('fecha_retiro', fecha);
  // los envíos que me asignaron y todavía no entregué (pueden ser de otros días)
  const pendientes = supabase.from('cargas').select('*').eq('repartidor_id', repartidorId).in('estado', ['pendiente', 'ausente']);
  const [dia, mismo, pend] = await Promise.all([
    delDia,
    codigo ? supabase.from('cargas').select('*').eq('codigo', codigo) : Promise.resolve({ data: [], error: null }),
    pendientes,
  ]);
  if (dia.error) throw dia.error;
  const todas = [...((dia.data as Carga[]) ?? []), ...((mismo.data as Carga[]) ?? []), ...((pend.data as Carga[]) ?? [])];
  return [...new Map(todas.map((c) => [c.id, c])).values()];
}

export async function actualizarCarga(id: string, cambios: Partial<Carga>): Promise<void> {
  const { error } = await supabase.from('cargas').update(cambios).eq('id', id);
  if (error) throw error;
}

export async function borrarCarga(carga: Carga): Promise<void> {
  const { error } = await supabase.from('cargas').delete().eq('id', carga.id);
  if (error) throw error;
  if (carga.foto_path) await supabase.storage.from('etiquetas').remove([carga.foto_path]);
}

export async function traerTarifas(repartidorId: string): Promise<Tarifas> {
  const { data } = await supabase.from('tarifas').select('*').eq('repartidor_id', repartidorId).maybeSingle();
  return {
    corto: Number(data?.corto ?? 0),
    largo: Number(data?.largo ?? 0),
    sabado: Number(data?.sabado ?? 0),
    caba: Number(data?.caba ?? 0),
    xl: Number(data?.xl ?? 0),
  };
}

export async function guardarTarifas(repartidorId: string, t: Tarifas): Promise<void> {
  const { error } = await supabase
    .from('tarifas')
    .upsert({ repartidor_id: repartidorId, ...t, actualizado_en: new Date().toISOString() });
  if (error && /caba|xl/.test(error.message)) {
    // Supabase todavía sin la migración 010: se guardan solo corto, largo y sábado
    const { error: e2 } = await supabase
      .from('tarifas')
      .upsert({ repartidor_id: repartidorId, corto: t.corto, largo: t.largo, sabado: t.sabado, actualizado_en: new Date().toISOString() });
    if (e2) throw e2;
    return;
  }
  if (error) throw error;
}

export async function colectasEntre(repartidorId: string, desde: string, hasta: string): Promise<Colecta[]> {
  const { data, error } = await supabase
    .from('colectas')
    .select('*')
    .eq('repartidor_id', repartidorId)
    .gte('fecha', desde)
    .lte('fecha', hasta)
    .order('fecha', { ascending: false });
  if (error) throw error;
  return data as Colecta[];
}

export async function agregarColecta(c: Omit<Colecta, 'id'>): Promise<void> {
  const { error } = await supabase.from('colectas').insert(c);
  if (error) throw error;
}

export async function actualizarColecta(id: string, cambios: Partial<Colecta>): Promise<void> {
  const { error } = await supabase.from('colectas').update(cambios).eq('id', id);
  if (error) throw error;
}

export async function borrarColecta(id: string): Promise<void> {
  const { error } = await supabase.from('colectas').delete().eq('id', id);
  if (error) throw error;
}

export async function adelantosEntre(repartidorId: string, desde: string, hasta: string): Promise<Adelanto[]> {
  const { data, error } = await supabase
    .from('adelantos')
    .select('*')
    .eq('repartidor_id', repartidorId)
    .gte('fecha', desde)
    .lte('fecha', hasta)
    .order('fecha', { ascending: false });
  if (error) throw error;
  return data as Adelanto[];
}

export async function pagoDeSemana(repartidorId: string, semanaInicio: string): Promise<Pago | null> {
  const { data } = await supabase
    .from('pagos')
    .select('*')
    .eq('repartidor_id', repartidorId)
    .eq('semana_inicio', semanaInicio)
    .maybeSingle();
  return (data as Pago) ?? null;
}
