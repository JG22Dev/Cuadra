import { useCallback, useEffect, useState } from 'react';
import type { Adelanto, Carga, Colecta, Localidad, Pago, Perfil, Tarifas } from '../shared';
import { mensajeError, supabase } from './supabase';

async function todas<T>(consulta: () => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const { data, error } = await consulta();
  if (error) throw error;
  return (data as T[]) ?? [];
}

/** Trae de a 1000 filas hasta tener todo (Supabase corta en 1000 por consulta). */
export async function cargasEntre(desde: string, hasta: string, repartidorId?: string): Promise<Carga[]> {
  const res: Carga[] = [];
  for (let desdeFila = 0; ; desdeFila += 1000) {
    let q = supabase.from('cargas').select('*').gte('fecha_retiro', desde).lte('fecha_retiro', hasta);
    if (repartidorId) q = q.eq('repartidor_id', repartidorId);
    const { data, error } = await q.order('creado_en', { ascending: false }).range(desdeFila, desdeFila + 999);
    if (error) throw error;
    res.push(...(data as Carga[]));
    if (!data || data.length < 1000) break;
  }
  // Las fotos que cargó el admin sin repartidor no son de nadie todavía: se ven solo en Asignar envíos.
  return res.filter((c) => !c.por_asignar);
}

/** Envíos que el admin cargó con foto y todavía no repartió. */
export async function cargasSinAsignar(): Promise<Carga[]> {
  const { data, error } = await supabase.from('cargas').select('*').eq('por_asignar', true).order('creado_en').range(0, 4999);
  if (error) throw error;
  return data as Carga[];
}

export const perfiles = () => todas<Perfil>(() => supabase.from('perfiles').select('*').order('nombre'));
export const localidades = () => todas<Localidad>(() => supabase.from('localidades').select('*').order('partido').order('nombre'));
export const colectasEntre = (desde: string, hasta: string) =>
  todas<Colecta>(() => supabase.from('colectas').select('*').gte('fecha', desde).lte('fecha', hasta));
export const adelantosEntre = (desde: string, hasta: string) =>
  todas<Adelanto>(() => supabase.from('adelantos').select('*').gte('fecha', desde).lte('fecha', hasta).order('fecha'));
export const pagosDeSemana = (semana: string) => todas<Pago>(() => supabase.from('pagos').select('*').eq('semana_inicio', semana));

export async function tarifasDeTodos(): Promise<Map<string, Tarifas>> {
  const filas = await todas<Tarifas & { repartidor_id: string }>(() => supabase.from('tarifas').select('*'));
  return new Map(
    filas.map((f) => [
      f.repartidor_id,
      { corto: Number(f.corto), largo: Number(f.largo), sabado: Number(f.sabado), caba: Number(f.caba ?? 0), xl: Number(f.xl ?? 0) },
    ]),
  );
}

/** Tarifas que fijó el admin para cada repartidor (lo que él les paga). Si falta la tabla (005), devuelve vacío. */
export async function tarifasAdmin(): Promise<Map<string, Tarifas>> {
  const { data, error } = await supabase.from('tarifas_admin').select('*');
  if (error) return new Map();
  return new Map(
    ((data as (Tarifas & { repartidor_id: string })[]) ?? []).map((f) => [
      f.repartidor_id,
      { corto: Number(f.corto), largo: Number(f.largo), sabado: Number(f.sabado), caba: Number(f.caba ?? 0), xl: Number(f.xl ?? 0) },
    ]),
  );
}

/** Carga datos y los recarga cuando cambian las dependencias. */
export function useDatos<T>(cargar: () => Promise<T>, deps: unknown[]) {
  const [datos, setDatos] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(true);
  const [vuelta, setVuelta] = useState(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const fn = useCallback(cargar, deps);
  useEffect(() => {
    let vigente = true;
    fn()
      .then((d) => {
        if (vigente) {
          setDatos(d);
          setError('');
        }
      })
      .catch((e) => vigente && setError(mensajeError(e)))
      .finally(() => vigente && setCargando(false));
    return () => {
      vigente = false;
    };
  }, [fn, vuelta]);
  return { datos, error, cargando, recargar: () => setVuelta((n) => n + 1) };
}

export function nombreDe(p: Pick<Perfil, 'nombre' | 'apellido' | 'usuario'> | undefined): string {
  if (!p) return '—';
  return [p.nombre, p.apellido].filter(Boolean).join(' ') || p.usuario;
}

/** Descarga una tabla como CSV que abre Excel (con ; y acentos bien). */
export function descargarCsv(nombre: string, filas: (string | number)[][]) {
  const texto = filas.map((f) => f.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n');
  const blob = new Blob(['﻿' + texto], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  a.click();
  URL.revokeObjectURL(a.href);
}
