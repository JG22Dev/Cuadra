// Otros formatos que exporta Cardinal, además del CSV de "selección":
//  · el Excel de ruta (route_*.xlsx): Fecha, Estado, Ext. ID, Int. ID, Tipo Orden, Destino, Localidad, Chofer…
//  · la hoja de ruta en PDF (route_*.pdf): dirección, INT. ID, EXT. ID, tracking y origen, sin estado.
// Todos se convierten a FilaLogistica, así Asignar, Revisar y Cierre los usan igual.
import { normalizar } from './etiqueta';
import { fechaDdMmAa, normalizarEstado, parsearListadoLogistica, type FilaLogistica } from './logistica';

const limpia = (t: unknown) => String(t ?? '').replace(/\s+/g, ' ').trim();
const SUFIJOS = /^(provincia de )?buenos aires$|^argentina$|^bs\.? ?as\.?$/;

/** "Calle 21 4302, Villa San Carlos, Buenos Aires" → calle y localidad. */
export function partirDireccion(completa: string): { direccion: string; localidad: string } {
  const partes = completa.split(',').map(limpia).filter(Boolean);
  while (partes.length > 1 && SUFIJOS.test(normalizar(partes[partes.length - 1]))) partes.pop();
  return { direccion: partes[0] ?? '', localidad: partes.length > 1 ? partes[partes.length - 1] : '' };
}

/** ¿La primera fila es el encabezado del Excel de ruta? */
export function esRutaTabla(encabezado: unknown[]): boolean {
  const n = encabezado.map((c) => normalizar(limpia(c)));
  return n.includes('ext id') && n.includes('int id') && n.includes('destino');
}

/** Excel de ruta (la tabla ya leída: filas de celdas). */
export function parsearRutaTabla(tabla: unknown[][]): FilaLogistica[] {
  if (tabla.length === 0) return [];
  const enc = tabla[0].map((c) => normalizar(limpia(c)));
  const col = (nombre: string) => enc.indexOf(nombre);
  const i = {
    fecha: col('fecha'),
    estado: col('estado'),
    ext: col('ext id'),
    int: col('int id'),
    tipo: col('tipo orden'),
    destino: col('destino'),
    cp: col('cp'),
    localidad: col('localidad'),
    nombre: col('nombre'),
    obs: col('observacion'),
    chofer: col('chofer'),
    cliente: col('cliente'),
  };
  const v = (f: unknown[], k: number) => (k >= 0 ? limpia(f[k]) : '');
  return tabla
    .slice(1)
    .filter((f) => v(f, i.ext) || v(f, i.int) || v(f, i.destino))
    .map((f) => {
      const completa = v(f, i.destino);
      const p = partirDireccion(completa);
      const estado = v(f, i.estado);
      const celdaFecha = i.fecha >= 0 ? f[i.fecha] : '';
      const fecha = celdaFecha instanceof Date ? celdaFecha.toISOString().slice(0, 10) : fechaDdMmAa(limpia(celdaFecha));
      return {
        fecha,
        idInterno: v(f, i.int),
        idExterno: v(f, i.ext),
        cliente: v(f, i.cliente),
        tipo: v(f, i.tipo),
        chofer: v(f, i.chofer),
        direccion: p.direccion,
        direccionCompleta: completa,
        localidad: v(f, i.localidad) || p.localidad,
        cp: v(f, i.cp),
        estado,
        estadoNormal: normalizarEstado(estado),
        observacion: [v(f, i.nombre), v(f, i.obs)].filter(Boolean).join(' · '),
      };
    });
}

/** ¿El texto es una hoja de ruta en PDF? */
export const esRutaPdf = (texto: string) => /INT\.\s*ID:/i.test(texto) && /EXT\.\s*ID:/i.test(texto);

/**
 * Hoja de ruta en PDF (el texto ya extraído, una línea por renglón).
 * Cada envío: la dirección (puede ocupar 2 renglones), INT. ID, EXT. ID, EXT. TRACKING y Origen.
 */
export function parsearRutaPdf(texto: string): FilaLogistica[] {
  const lineas = texto.split(/\r?\n/).map(limpia).filter(Boolean);
  const filas: FilaLogistica[] = [];
  let chofer = '';
  let fecha = '';
  let direccion: string[] = [];
  let actual: Partial<FilaLogistica> | null = null;
  const cerrar = () => {
    if (actual?.idInterno || actual?.idExterno) filas.push(actual as FilaLogistica);
    actual = null;
  };
  for (const l of lineas) {
    const enc = l.match(/^(.+?)\s+-\s+(\d{1,2}\/\d{1,2}\/\d{2,4})$/);
    if (enc) {
      chofer = enc[1].replace(/\s+/g, ' ');
      fecha = fechaDdMmAa(enc[2]);
      continue;
    }
    if (/^p[aá]gina\s+\d+/i.test(l)) continue;
    const id = l.match(/^(INT\. ID|EXT\. ID|EXT\. TRACKING|Origen):\s*(.*)$/i);
    if (!id) {
      if (actual) cerrar();
      direccion.push(l);
      continue;
    }
    if (!actual) {
      const completa = direccion.join(' ').replace(/\s+,/g, ',');
      const p = partirDireccion(completa);
      actual = {
        fecha,
        idInterno: '',
        idExterno: '',
        cliente: '',
        tipo: '',
        chofer,
        direccion: p.direccion,
        direccionCompleta: completa,
        localidad: p.localidad,
        cp: '',
        estado: '',
        estadoNormal: 'otro',
        sinEstado: true,
      };
      direccion = [];
    }
    const clave = id[1].toUpperCase();
    if (clave === 'INT. ID') actual.idInterno = id[2];
    else if (clave === 'EXT. ID') actual.idExterno = id[2];
    else if (clave === 'ORIGEN') {
      actual.tipo = /^ml$/i.test(id[2]) ? 'Flex' : id[2];
      actual.cliente = id[2] === 'ML' ? 'Mercado Libre' : id[2];
    }
  }
  cerrar();
  return filas;
}

export type FormatoListado = 'seleccion' | 'ruta-excel' | 'ruta-pdf';

/** Lee cualquiera de los formatos a partir del texto (CSV o PDF) o la tabla (Excel). */
export function leerListado(entrada: { texto?: string; tabla?: unknown[][] }): { formato: FormatoListado; filas: FilaLogistica[] } | null {
  if (entrada.tabla) {
    if (esRutaTabla(entrada.tabla[0] ?? [])) return { formato: 'ruta-excel', filas: parsearRutaTabla(entrada.tabla) };
    const n = (entrada.tabla[0] ?? []).map((c) => normalizar(limpia(c)).replace(/ /g, ''));
    if (n.includes('internalid')) {
      const csv = entrada.tabla.map((f) => f.map((c) => `"${limpia(c).replace(/"/g, '""')}"`).join(';')).join('\n');
      return { formato: 'seleccion', filas: parsearListadoLogistica(csv) };
    }
    return null;
  }
  const t = entrada.texto ?? '';
  if (esRutaPdf(t)) return { formato: 'ruta-pdf', filas: parsearRutaPdf(t) };
  const primera = normalizar(t.replace(/^﻿/, '').split(/\r?\n/, 1)[0] ?? '');
  if (primera.includes('internalid') && primera.includes('address')) return { formato: 'seleccion', filas: parsearListadoLogistica(t) };
  return null;
}

export interface TextoPdf {
  str: string;
  x: number;
  y: number; // en el PDF la y crece hacia arriba
  pagina: number;
}

/**
 * La hoja de ruta tiene las tarjetas en columnas: si se lee el texto "de corrido"
 * se mezclan. Agrupa los textos por columna (tomando como guía dónde empiezan los "INT. ID")
 * y los lee de arriba hacia abajo, columna por columna, página por página.
 */
export function textoPorColumnas(items: TextoPdf[]): string {
  const salida: string[] = [];
  const paginas = [...new Set(items.map((i) => i.pagina))].sort((a, b) => a - b);
  for (const p of paginas) {
    const deLaPagina = items.filter((i) => i.pagina === p && i.str.trim());
    const xs: number[] = [];
    for (const i of deLaPagina.filter((i) => /^INT\.\s*ID/i.test(i.str.trim()))) {
      if (!xs.some((x) => Math.abs(x - i.x) < 30)) xs.push(i.x);
    }
    xs.sort((a, b) => a - b);
    const columnaDe = (i: TextoPdf) => {
      let mejor = -1;
      for (const [k, x] of xs.entries()) if (i.x >= x - 30) mejor = k;
      return mejor;
    };
    const renglones = (lista: TextoPdf[]) => {
      const orden = [...lista].sort((a, b) => b.y - a.y || a.x - b.x);
      const res: string[] = [];
      let y = Number.NaN;
      for (const i of orden) {
        if (Math.abs(i.y - y) <= 2) res[res.length - 1] += ` ${i.str.trim()}`;
        else res.push(i.str.trim());
        y = i.y;
      }
      return res;
    };
    // Encabezado ("CHOFER - fecha", "PÁGINA n"): lo que está a la derecha de todo o arriba de todo.
    const enc = deLaPagina.filter((i) => /\s-\s\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(i.str.trim()) || /^p[aá]gina\s+\d+/i.test(i.str.trim()));
    salida.push(...renglones(enc));
    for (let k = 0; k < Math.max(xs.length, 1); k++) {
      salida.push(...renglones(deLaPagina.filter((i) => !enc.includes(i) && (xs.length === 0 || columnaDe(i) === Math.max(k, 0)))));
    }
  }
  return salida.join('\n');
}
