import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import type { Carga } from '../shared';
import { useAlSincronizar, useCola, type CargaLocal } from './cola';
import { cargasEntre } from './datos';
import { useSesion } from './sesion';
import { mensajeError } from './supabase';

/** Convierte una carga que todavía está en el celular al mismo formato que las del servidor. */
export function localAcarga(l: CargaLocal): Carga & { local: true } {
  return {
    id: `local-${l.client_id}`,
    client_id: l.client_id,
    repartidor_id: l.repartidor_id,
    codigo: l.codigo,
    direccion: l.direccion,
    localidad: l.localidad,
    partido: l.partido,
    tipo: l.tipo,
    distancia: l.distancia,
    distancia_cambiada: l.distancia_cambiada,
    estado: l.estado,
    fecha_retiro: l.fecha_retiro,
    fecha_entrega: l.fecha_entrega,
    intentos: 1,
    nota: l.nota,
    foto_path: null,
    lat: null,
    lng: null,
    creado_en: l.creado_en,
    local: true,
  };
}

export type CargaVista = Carga & { local?: boolean };

/** Cargas del servidor + las que todavía están en el celular, para un rango de fechas. */
export function useCargas(desde: string, hasta: string) {
  const { perfil } = useSesion();
  const { items } = useCola();
  const [servidor, setServidor] = useState<Carga[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');

  const recargar = useCallback(async () => {
    if (!perfil) return;
    setCargando(true);
    try {
      setServidor(await cargasEntre(perfil.id, desde, hasta));
      setError('');
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setCargando(false);
    }
  }, [perfil, desde, hasta]);

  useFocusEffect(
    useCallback(() => {
      recargar();
    }, [recargar]),
  );
  useAlSincronizar(recargar);

  const yaSubidas = new Set(servidor.map((c) => c.client_id));
  const locales = items
    .filter((l) => l.fecha_retiro >= desde && l.fecha_retiro <= hasta && !yaSubidas.has(l.client_id))
    .map(localAcarga);
  const cargas: CargaVista[] = [...locales, ...servidor].sort((a, b) => b.creado_en.localeCompare(a.creado_en));

  return { cargas, cargando, error, recargar };
}
