// Lectura de los listados que exporta la logística (sistema Cardinal, archivo CSV separado por ;)
// y cruce con lo que cargó el equipo en Cuadra.
import { claveDireccion } from './calculos';
import { buscarZona, normalizar } from './etiqueta';
import type { Carga, Distancia, Estado, Localidad, Tipo } from './tipos';

/** Cómo quedó el envío según la logística, agrupado en pocos estados. */
export type EstadoLogistica = 'entregado' | 'cancelado' | 'en_curso' | 'no_entregado' | 'otro';

export interface FilaLogistica {
  fecha: string; // AAAA-MM-DD
  idInterno: string;
  idExterno: string;
  cliente: string;
  tipo: string; // Flex, Normal, Retiro, Inversa…
  chofer: string;
  direccion: string; // calle y número, sin la localidad
  direccionCompleta: string;
  localidad: string;
  cp: string;
  estado: string; // tal cual viene: "Entregado", "En Reparto"…
  estadoNormal: EstadoLogistica;
  /** el archivo no dice si se entregó (hoja de ruta en PDF): el estado no se compara */
  sinEstado?: boolean;
  /** observación del destinatario (entre calles, barrio, horario), si el archivo la trae */
  observacion?: string;
}

const COLUMNAS = ['entrega', 'internalid', 'externalid', 'client', 'tipo', 'chofer', 'address', 'town', 'cp', 'status'];

/** Separa una línea CSV respetando comillas ("a;b" y "" adentro de comillas). */
function partirLinea(linea: string, sep: string): string[] {
  const res: string[] = [];
  let actual = '';
  let enComillas = false;
  for (let i = 0; i < linea.length; i++) {
    const ch = linea[i];
    if (enComillas) {
      if (ch === '"' && linea[i + 1] === '"') {
        actual += '"';
        i++;
      } else if (ch === '"') enComillas = false;
      else actual += ch;
    } else if (ch === '"') enComillas = true;
    else if (ch === sep) {
      res.push(actual);
      actual = '';
    } else actual += ch;
  }
  res.push(actual);
  return res.map((v) => v.trim());
}

export function normalizarEstado(estado: string): EstadoLogistica {
  const e = normalizar(estado);
  if (e === 'entregado') return 'entregado';
  if (e.includes('cancelado')) return 'cancelado';
  if (['en reparto', 'asignado', 'primera visita', 'en camino', 'retirado'].includes(e)) return 'en_curso';
  if (['reprogramado', 'entrega diferida', 'no entregado', 'ausente', 'rechazado', 'devuelto'].some((x) => e.includes(x))) return 'no_entregado';
  return 'otro';
}

/** "04/12/26" → "2026-12-04" */
export function fechaDdMmAa(t: string): string {
  const m = t.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:\s.*)?$/);
  if (!m) return '';
  const anio = m[3].length === 2 ? `20${m[3]}` : m[3];
  return `${anio}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

/** ¿El texto parece un listado exportado de la logística (con encabezado internalID / externalID)? */
export function esListadoLogistica(texto: string): boolean {
  const primera = texto.replace(/^﻿/, '').split(/\r?\n/, 1)[0] ?? '';
  const n = normalizar(primera);
  return n.includes('internalid') && n.includes('address');
}

/** Lee el CSV de la logística. Acepta ; o , como separador y las columnas en cualquier orden. */
export function parsearListadoLogistica(texto: string): FilaLogistica[] {
  const lineas = texto.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  if (lineas.length === 0) return [];
  const sep = (lineas[0].match(/;/g)?.length ?? 0) >= (lineas[0].match(/,/g)?.length ?? 0) ? ';' : ',';
  const enc = partirLinea(lineas[0], sep).map((c) => normalizar(c).replace(/ /g, ''));
  const idx = Object.fromEntries(COLUMNAS.map((c) => [c, enc.indexOf(c)]));
  const val = (fila: string[], col: string) => (idx[col] >= 0 ? fila[idx[col]] ?? '' : '');

  return lineas.slice(1).map((l) => {
    const f = partirLinea(l, sep);
    const direccionCompleta = val(f, 'address');
    const estado = val(f, 'status');
    return {
      fecha: fechaDdMmAa(val(f, 'entrega')),
      idInterno: val(f, 'internalid'),
      idExterno: val(f, 'externalid'),
      cliente: val(f, 'client'),
      tipo: val(f, 'tipo'),
      chofer: val(f, 'chofer').replace(/\s+/g, ' ').trim(),
      direccion: direccionCompleta.split(',')[0].trim(),
      direccionCompleta,
      localidad: val(f, 'town'),
      cp: val(f, 'cp'),
      estado,
      estadoNormal: normalizarEstado(estado),
    };
  });
}

export interface Cruce {
  fila: FilaLogistica;
  carga: Carga | null;
  /** cómo se encontró la carga: por código o por dirección */
  por: 'codigo' | 'direccion' | null;
}

export interface ResultadoCruce {
  /** entregado en la logística y entregado en Cuadra */
  coinciden: Cruce[];
  /** la logística lo da entregado pero nadie lo cargó en Cuadra */
  entregadoSinCargar: Cruce[];
  /** cargado como entregado en Cuadra, pero en la logística figura distinto (en reparto, reprogramado…) */
  estadoDistinto: Cruce[];
  /** en Cuadra figura ausente/rechazado/pendiente */
  noEntregados: Cruce[];
  /** cancelado en la logística pero alguien lo cargó */
  canceladosConCarga: Cruce[];
  /** en la logística, todavía en curso o reprogramado, y sin cargar en Cuadra */
  pendientesLogistica: Cruce[];
  /** cargas de Cuadra que no aparecen en el listado (particulares, u otra logística) */
  fueraDeLista: Carga[];
}

/**
 * Cruza el listado de la logística con las cargas de Cuadra.
 * Primero busca por código (externalID o internalID contra el código leído del QR);
 * si no hay, por dirección (calle y número escritos parecido) y localidad.
 */
export function cruzarListado(filas: FilaLogistica[], cargas: Carga[]): ResultadoCruce {
  const libres = new Set(cargas);
  const porCodigo = new Map<string, Carga>();
  for (const c of cargas) if (c.codigo) porCodigo.set(c.codigo.trim(), c);
  const loc = (t: string) => normalizar(t).replace(/\b(este|oeste|centro)\b/g, '').trim();

  const cruces: Cruce[] = filas.map((fila) => {
    for (const id of [fila.idExterno, fila.idInterno]) {
      const c = id ? porCodigo.get(id.trim()) : undefined;
      if (c && libres.has(c)) {
        libres.delete(c);
        return { fila, carga: c, por: 'codigo' };
      }
    }
    const clave = claveDireccion(fila.direccion);
    if (clave) {
      const c = [...libres].find(
        (x) => claveDireccion(x.direccion) === clave && (!x.localidad || !fila.localidad || loc(x.localidad) === loc(fila.localidad) || loc(x.localidad).includes(loc(fila.localidad)) || loc(fila.localidad).includes(loc(x.localidad))),
      );
      if (c) {
        libres.delete(c);
        return { fila, carga: c, por: 'direccion' };
      }
    }
    return { fila, carga: null, por: null };
  });

  const r: ResultadoCruce = {
    coinciden: [],
    entregadoSinCargar: [],
    estadoDistinto: [],
    noEntregados: [],
    canceladosConCarga: [],
    pendientesLogistica: [],
    fueraDeLista: [...libres],
  };
  for (const x of cruces) {
    const e = x.fila.estadoNormal;
    if (!x.carga) {
      if (e === 'entregado') r.entregadoSinCargar.push(x);
      else if (e === 'en_curso' || e === 'no_entregado') r.pendientesLogistica.push(x);
      continue; // cancelados sin carga: no hay nada que revisar
    }
    if (e === 'cancelado') r.canceladosConCarga.push(x);
    else if (x.carga.estado !== 'entregado') r.noEntregados.push(x);
    else if (e === 'entregado') r.coinciden.push(x);
    else r.estadoDistinto.push(x);
  }
  return r;
}

/** Choferes que aparecen en el listado (para filtrar), sin repetir. */
export function choferesDelListado(filas: FilaLogistica[]): string[] {
  return [...new Set(filas.map((f) => f.chofer).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
}

/** Fechas que aparecen en el listado, de la más nueva a la más vieja. */
export function fechasDelListado(filas: FilaLogistica[]): string[] {
  return [...new Set(filas.map((f) => f.fecha).filter(Boolean))].sort().reverse();
}

/** Datos para crear una carga en Cuadra a partir de una fila del listado de la logística. */
export function filaACarga(fila: FilaLogistica, localidades: Localidad[]) {
  const zona = buscarZona(`${fila.localidad} ${fila.direccionCompleta}`, localidades);
  const tipoNorm = normalizar(fila.tipo);
  const tipo: Tipo = tipoNorm.includes('turbo') ? 'turbo' : 'flex';
  const entregado = fila.estadoNormal === 'entregado';
  return {
    codigo: fila.idExterno || fila.idInterno || null,
    direccion: fila.direccion,
    localidad: zona?.localidad || fila.localidad,
    partido: zona?.partido ?? '',
    tipo,
    distancia: zona?.distancia ?? ('corto' as Distancia),
    estado: (entregado ? 'entregado' : 'pendiente') as Estado,
    fecha_retiro: fila.fecha,
    fecha_entrega: entregado ? fila.fecha : null,
    nota: [fila.cliente, tipoNorm && tipoNorm !== 'flex' ? fila.tipo : ''].filter(Boolean).join(' · '),
  };
}
