// Cotejo (solo admin): cuando el admin le saca foto a una etiqueta que ya cargó un repartidor,
// no se crea otro envío: se compara lo de la foto con lo que cargó él, y el admin decide.
import { Alert } from 'react-native';
import { cambiosParaCorregir, compararCarga, type Carga, type Diferencia, type Referencia } from '../shared';
import type { ValoresCarga } from '../ui/CamposCarga';
import { supabase } from './supabase';

export type DecisionCotejo = 'aprobar' | 'corregir' | 'despues';

/** Lo que dice la foto del admin. Lo que no se leyó (QR solo, zona desconocida) no se compara. */
export function referenciaDe(v: ValoresCarga): Referencia {
  const conDireccion = Boolean(v.direccion.trim());
  const conZona = Boolean(v.partido.trim());
  return {
    direccion: conDireccion ? v.direccion : undefined,
    localidad: conZona ? v.localidad : undefined,
    partido: conZona ? v.partido : undefined,
    distancia: conZona || v.distancia_cambiada ? v.distancia : undefined,
    tipo: conDireccion ? v.tipo : undefined,
  };
}

export const diferenciasCon = (carga: Carga, v: ValoresCarga): Diferencia[] =>
  compararCarga(carga, referenciaDe(v)).filter((d) => d.importante);

/** Envíos ya cargados con estos códigos (por cualquiera del equipo). */
export async function cargasPorCodigos(codigos: string[]): Promise<Map<string, Carga>> {
  if (codigos.length === 0) return new Map();
  const { data, error } = await supabase.from('cargas').select('*').in('codigo', codigos);
  if (error) throw error;
  return new Map(((data as Carga[]) ?? []).filter((c) => c.codigo).map((c) => [c.codigo as string, c]));
}

/** Guarda la decisión: aprobar marca revisado; corregir pisa solo lo que estaba distinto. */
export async function aplicarCotejo(carga: Carga, v: ValoresCarga, decision: DecisionCotejo, adminId: string): Promise<void> {
  if (decision === 'despues') return;
  const marca = { revisado_en: new Date().toISOString(), revisado_por: adminId };
  const cambios = decision === 'corregir' ? cambiosParaCorregir(diferenciasCon(carga, v), referenciaDe(v)) : {};
  const { error } = await supabase.from('cargas').update({ ...cambios, ...marca }).eq('id', carga.id);
  if (error) throw /revisado/.test(error.message) ? new Error('Falta correr la migración 006 en Supabase') : error;
}

export const textoDiferencias = (d: Diferencia[]) => d.map((x) => `• ${x.etiqueta}: ${x.cargado} → ${x.correcto}`).join('\n');

/** Para una foto suelta: pregunta qué hacer. */
export function preguntarCotejo(nombre: string, diferencias: Diferencia[]): Promise<DecisionCotejo | 'cancelar'> {
  return new Promise((ok) => {
    if (diferencias.length === 0) {
      Alert.alert(`Ya lo cargó ${nombre}`, 'Coincide con lo que cargó ✓\n\nNo se crea otro envío.', [
        { text: 'Cancelar', style: 'cancel', onPress: () => ok('cancelar') },
        { text: 'Aprobar', onPress: () => ok('aprobar') },
      ]);
      return;
    }
    Alert.alert(
      `Ya lo cargó ${nombre}, pero hay diferencias`,
      `Lo que cargó → lo que dice tu foto:\n${textoDiferencias(diferencias)}`,
      [
        { text: 'Cancelar', style: 'cancel', onPress: () => ok('cancelar') },
        { text: `Lo de ${nombre} está bien`, onPress: () => ok('aprobar') },
        { text: 'Corregir con mi foto', onPress: () => ok('corregir') },
      ],
      { cancelable: false },
    );
  });
}
