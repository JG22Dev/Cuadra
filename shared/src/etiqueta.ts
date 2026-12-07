// Lee los datos de una etiqueta: el código del QR y la dirección del texto (OCR).
import type { Distancia, Localidad, Tipo } from './tipos';

/** Pasa a minúsculas y saca acentos, para comparar textos sin importar cómo vienen escritos. */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Código del envío a partir del contenido del QR.
 * Las etiquetas Flex traen un JSON con "id"; otras traen el número solo.
 */
export function codigoDesdeQr(qr: string | null | undefined): string | null {
  if (!qr) return null;
  const limpio = qr.trim();
  if (!limpio) return null;
  try {
    const datos = JSON.parse(limpio);
    if (datos && typeof datos === 'object') {
      const id = datos.id ?? datos.shipment_id ?? datos.envio;
      if (id !== undefined && id !== null && String(id).trim()) return String(id).trim();
    }
  } catch {
    // no es JSON: seguimos
  }
  const numero = limpio.match(/\d{8,20}/);
  if (numero) return numero[0];
  return limpio.slice(0, 80);
}

export interface ZonaEncontrada {
  localidad: string;
  partido: string;
  distancia: Distancia;
}

/**
 * Busca en el texto una localidad (o, si no hay, un partido) de la lista de zonas.
 * Prefiere el nombre más largo: "Quilmes Oeste" gana sobre "Quilmes".
 */
export function buscarZona(texto: string, localidades: Localidad[]): ZonaEncontrada | null {
  const t = ` ${normalizar(texto)} `;
  const porLargo = [...localidades].sort((a, b) => b.nombre.length - a.nombre.length);
  for (const l of porLargo) {
    if (t.includes(` ${normalizar(l.nombre)} `)) {
      return { localidad: l.nombre, partido: l.partido, distancia: l.distancia };
    }
  }
  const partidos = [...new Map(localidades.map((l) => [l.partido, l])).values()].sort(
    (a, b) => b.partido.length - a.partido.length,
  );
  for (const l of partidos) {
    if (t.includes(` ${normalizar(l.partido)} `)) {
      return { localidad: '', partido: l.partido, distancia: l.distancia };
    }
  }
  return null;
}

/** Distancia sugerida para una localidad o partido ya elegidos. Si no se conoce, "corto". */
export function sugerirDistancia(localidad: string, partido: string, localidades: Localidad[]): Distancia {
  const nl = normalizar(localidad);
  const np = normalizar(partido);
  const exacta = localidades.find((l) => normalizar(l.nombre) === nl && (!np || normalizar(l.partido) === np));
  if (exacta) return exacta.distancia;
  const delPartido = localidades.find((l) => normalizar(l.partido) === np || normalizar(l.partido) === nl);
  return delPartido?.distancia ?? 'corto';
}

const ETIQUETAS_DIRECCION = /^(direcci[oó]n|domicilio|entregar en|destino)\s*[:.-]?\s*/i;
const NO_ES_DIRECCION = /(tel[eé]fono|tel\.|cel|cp\b|c\.p\.|codigo postal|c[oó]digo postal|remitente|venta|pack|env[ií]o|dni|cuit|referencia|barrio)/i;
const CALLE_Y_NUMERO = /^[A-Za-zÀ-ÿ0-9 .°º'"/-]{3,}?\s\d{1,5}\b/;

/** Extrae la dirección (calle y número) del texto de la etiqueta. Si no la encuentra, devuelve "". */
export function buscarDireccion(texto: string): string {
  const lineas = texto
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  for (let i = 0; i < lineas.length; i++) {
    const linea = lineas[i];
    if (ETIQUETAS_DIRECCION.test(linea)) {
      const resto = linea.replace(ETIQUETAS_DIRECCION, '').trim();
      if (resto) return limpiarDireccion(resto);
      if (lineas[i + 1]) return limpiarDireccion(lineas[i + 1]);
    }
  }
  for (const linea of lineas) {
    if (NO_ES_DIRECCION.test(linea)) continue;
    if (CALLE_Y_NUMERO.test(linea)) return limpiarDireccion(linea);
  }
  return '';
}

function limpiarDireccion(d: string): string {
  return d
    .replace(/\s*[-,]?\s*(cp|c\.p\.)\s*:?\s*\d{4}.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface DatosEtiqueta {
  codigo: string | null;
  direccion: string;
  localidad: string;
  partido: string;
  tipo: Tipo;
  distancia: Distancia;
  /** true si falta algo importante y conviene que el repartidor lo revise */
  revisar: boolean;
  motivo: string;
}

/** Junta todo: QR + texto leído → datos listos para la carga. */
export function leerEtiqueta(qr: string | null, textoOcr: string, localidades: Localidad[]): DatosEtiqueta {
  const codigo = codigoDesdeQr(qr);
  const texto = textoOcr ?? '';
  const direccion = buscarDireccion(texto);
  const zona = buscarZona(texto, localidades);
  const tipo: Tipo = /\bturbo\b/i.test(texto) ? 'turbo' : codigo ? 'flex' : 'particular';

  const faltan: string[] = [];
  if (!direccion) faltan.push('No se leyó la dirección');
  else if (!/\d/.test(direccion)) faltan.push('Falta la altura');
  if (!zona) faltan.push('No se reconoció la localidad');

  return {
    codigo,
    direccion,
    localidad: zona?.localidad ?? '',
    partido: zona?.partido ?? '',
    tipo,
    distancia: zona?.distancia ?? 'corto',
    revisar: faltan.length > 0,
    motivo: faltan.join(' · '),
  };
}
