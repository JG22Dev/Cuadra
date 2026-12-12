import { claveDireccion } from './calculos';
import { normalizar } from './etiqueta';
import { ETIQUETA_ESTADO, ETIQUETA_TIPO, type Carga, type Distancia, type Estado, type Tipo } from './tipos';

/**
 * Revisión de cargas: compara lo que cargó un repartidor con un dato de referencia
 * (el listado de la logística, o la foto que sacó el admin) y dice qué está distinto.
 */
export type CampoRevision = 'distancia' | 'zona' | 'direccion' | 'tipo' | 'estado';

export interface Diferencia {
  campo: CampoRevision;
  etiqueta: string; // "Corto / largo", "Zona"…
  cargado: string; // lo que cargó el repartidor
  correcto: string; // lo que dice la referencia
  /** el estado es informativo: no cambia la plata ni se corrige solo */
  importante: boolean;
}

/** Lo que se sabe con seguridad del envío. Los campos vacíos no se comparan. */
export interface Referencia {
  direccion?: string;
  localidad?: string;
  partido?: string;
  distancia?: Distancia;
  tipo?: Tipo;
  estado?: Estado;
}

const NOMBRE_DISTANCIA: Record<Distancia, string> = { corto: 'Corto', largo: 'Largo' };
const sinPuntos = (t: string) => normalizar(t).replace(/\b(este|oeste|centro|norte|sur)\b/g, '').replace(/\s+/g, ' ').trim();
const zonaTexto = (localidad?: string, partido?: string) => [localidad, partido].filter(Boolean).join(', ') || '(sin zona)';

/** Mismo lugar: compara partido si los dos lo tienen; si no, la localidad. */
function mismaZona(c: Carga, r: Referencia): boolean {
  if (c.partido && r.partido) return sinPuntos(c.partido) === sinPuntos(r.partido);
  if (!r.localidad) return true;
  if (!c.localidad) return false;
  const a = sinPuntos(c.localidad);
  const b = sinPuntos(r.localidad);
  return a === b || a.includes(b) || b.includes(a);
}

export function compararCarga(c: Carga, r: Referencia): Diferencia[] {
  const d: Diferencia[] = [];
  if (r.distancia && c.distancia !== r.distancia) {
    d.push({ campo: 'distancia', etiqueta: 'Corto / largo', cargado: NOMBRE_DISTANCIA[c.distancia], correcto: NOMBRE_DISTANCIA[r.distancia], importante: true });
  }
  if ((r.partido || r.localidad) && !mismaZona(c, r)) {
    d.push({ campo: 'zona', etiqueta: 'Zona', cargado: zonaTexto(c.localidad, c.partido), correcto: zonaTexto(r.localidad, r.partido), importante: true });
  }
  if (r.direccion?.trim()) {
    const a = claveDireccion(c.direccion ?? '');
    const b = claveDireccion(r.direccion);
    if (!a || (b && a !== b)) {
      d.push({ campo: 'direccion', etiqueta: 'Dirección', cargado: c.direccion?.trim() || '(sin dirección)', correcto: r.direccion.trim(), importante: true });
    }
  }
  // XL lo marca el admin y la logística no lo distingue: no se toma como error.
  if (r.tipo && c.tipo !== r.tipo && c.tipo !== 'xl') {
    d.push({ campo: 'tipo', etiqueta: 'Tipo', cargado: ETIQUETA_TIPO[c.tipo], correcto: ETIQUETA_TIPO[r.tipo], importante: true });
  }
  // Un envío pendiente en la logística puede estar ausente o reprogramado: solo avisa si uno dice entregado y el otro no.
  if (r.estado && (c.estado === 'entregado') !== (r.estado === 'entregado')) {
    d.push({ campo: 'estado', etiqueta: 'Estado', cargado: ETIQUETA_ESTADO[c.estado], correcto: ETIQUETA_ESTADO[r.estado], importante: false });
  }
  return d;
}

/** Los cambios a guardar para dejar la carga como dice la referencia (solo lo importante). */
export function cambiosParaCorregir(diferencias: Diferencia[], r: Referencia): Partial<Carga> {
  const cambios: Partial<Carga> = {};
  for (const x of diferencias) {
    if (x.campo === 'distancia' && r.distancia) Object.assign(cambios, { distancia: r.distancia, distancia_cambiada: false });
    if (x.campo === 'zona') Object.assign(cambios, { localidad: r.localidad ?? '', partido: r.partido ?? '' });
    if (x.campo === 'direccion' && r.direccion) cambios.direccion = r.direccion;
    if (x.campo === 'tipo' && r.tipo) cambios.tipo = r.tipo;
  }
  return cambios;
}

export const estaBien = (d: Diferencia[]) => !d.some((x) => x.importante);
