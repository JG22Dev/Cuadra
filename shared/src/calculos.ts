// Cuentas: resúmenes, plata de la semana y envíos repetidos.
import { esSabado } from './fechas';
import { normalizar } from './etiqueta';
import { loPagaElAdmin, tarifaDeZona, type Adelanto, type Carga, type Colecta, type Distancia, type Tarifas } from './tipos';

export interface Resumen {
  total: number;
  flex: number;
  turbo: number;
  particular: number;
  xl: number;
  cortos: number;
  largos: number;
  /** cuántos hay de cada zona (CABA, Corto, Largo, XL) */
  zonas: Record<Distancia, number>;
  entregados: number;
  noEntregados: number;
}

export function resumir(cargas: Pick<Carga, 'tipo' | 'distancia' | 'estado'>[]): Resumen {
  const r: Resumen = {
    total: 0,
    flex: 0,
    turbo: 0,
    particular: 0,
    xl: 0,
    cortos: 0,
    largos: 0,
    zonas: { caba: 0, corto: 0, largo: 0, xl: 0 },
    entregados: 0,
    noEntregados: 0,
  };
  for (const c of cargas) {
    r.total++;
    r[c.tipo] = (r[c.tipo] ?? 0) + 1;
    r.zonas[c.distancia] = (r.zonas[c.distancia] ?? 0) + 1;
    if (c.distancia === 'corto') r.cortos++;
    else if (c.distancia === 'largo') r.largos++;
    if (c.estado === 'entregado') r.entregados++;
    else if (c.estado !== 'devuelto') r.noEntregados++;
  }
  return r;
}

export interface Liquidacion {
  /** paquetes entregados que se cobran, separados por cómo se pagan */
  cortos: number;
  largos: number;
  cabas: number;
  xls: number;
  sabado: number;
  importeCortos: number;
  importeLargos: number;
  importeCabas: number;
  importeXls: number;
  importeSabado: number;
  colectas: number;
  importeColectas: number;
  subtotal: number;
  adelantos: number;
  aPagar: number;
}

/**
 * Plata de un período. Cuenta los paquetes ENTREGADOS según la fecha de retiro
 * (si retiró el sábado y entregó el lunes, cuenta para la semana del sábado).
 * Los sábados se pagan con la tarifa de sábado, sin importar si es corto o largo.
 */
export function liquidar(
  cargas: Pick<Carga, 'distancia' | 'estado' | 'fecha_retiro'>[],
  tarifas: Tarifas,
  colectas: Pick<Colecta, 'monto' | 'lo_pago_yo'>[] = [],
  adelantos: Pick<Adelanto, 'monto'>[] = [],
): Liquidacion {
  const n: Record<Distancia, number> = { caba: 0, corto: 0, largo: 0, xl: 0 };
  let sabado = 0;
  for (const c of cargas) {
    if (c.estado !== 'entregado') continue;
    if (esSabado(c.fecha_retiro)) sabado++;
    else n[c.distancia] = (n[c.distancia] ?? 0) + 1;
  }
  const { corto: cortos, largo: largos, caba: cabas, xl: xls } = n;
  const importeCortos = cortos * tarifaDeZona(tarifas, 'corto');
  const importeLargos = largos * tarifaDeZona(tarifas, 'largo');
  const importeCabas = cabas * tarifaDeZona(tarifas, 'caba');
  const importeXls = xls * tarifaDeZona(tarifas, 'xl');
  const importeSabado = sabado * Number(tarifas.sabado || 0);
  // Solo los extras que el admin marcó como suyos (los demás los paga otro).
  const deAdmin = colectas.filter(loPagaElAdmin);
  const importeColectas = deAdmin.reduce((s, c) => s + Number(c.monto || 0), 0);
  const subtotal = importeCortos + importeLargos + importeCabas + importeXls + importeSabado + importeColectas;
  const totalAdelantos = adelantos.reduce((s, a) => s + Number(a.monto || 0), 0);
  return {
    cortos,
    largos,
    cabas,
    xls,
    sabado,
    importeCortos,
    importeLargos,
    importeCabas,
    importeXls,
    importeSabado,
    colectas: deAdmin.length,
    importeColectas,
    subtotal,
    adelantos: totalAdelantos,
    aPagar: subtotal - totalAdelantos,
  };
}

export function pesos(n: number): string {
  return '$ ' + Math.round(n).toLocaleString('es-AR');
}

/** Clave para detectar la misma dirección escrita parecido. */
export function claveDireccion(direccion: string): string {
  return normalizar(direccion)
    .replace(/\b(av|avda|avenida)\b/g, 'av')
    .replace(/\b(calle|n|nro|numero)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface AvisoRepetido {
  /** mismo código de QR: es el mismo paquete escaneado de nuevo */
  mismoCodigo: Pick<Carga, 'codigo' | 'direccion' | 'creado_en' | 'estado'>[];
  /** misma dirección, otro código: suele ser otro paquete del mismo comprador */
  mismaDireccion: Pick<Carga, 'codigo' | 'direccion' | 'creado_en' | 'estado'>[];
}

export function buscarRepetidos<T extends Pick<Carga, 'codigo' | 'direccion' | 'creado_en' | 'estado'>>(
  nueva: { codigo: string | null; direccion: string },
  existentes: T[],
): { mismoCodigo: T[]; mismaDireccion: T[] } {
  const clave = claveDireccion(nueva.direccion);
  const mismoCodigo = nueva.codigo ? existentes.filter((e) => e.codigo && e.codigo === nueva.codigo) : [];
  const mismaDireccion = clave
    ? existentes.filter((e) => !mismoCodigo.includes(e) && claveDireccion(e.direccion) === clave)
    : [];
  return { mismoCodigo, mismaDireccion };
}

export interface ResultadoCierre {
  coinciden: string[];
  faltanCargar: string[];
  noEntregados: Carga[];
  fueraDeLista: Carga[];
}

/** Compara la lista de códigos de la logística con lo que cargó el equipo ese día. */
export function compararCierre(codigosLista: string[], cargas: Carga[]): ResultadoCierre {
  const lista = new Set(codigosLista.map((c) => c.trim()).filter(Boolean));
  const porCodigo = new Map(cargas.filter((c) => c.codigo).map((c) => [c.codigo as string, c]));
  const coinciden: string[] = [];
  const faltanCargar: string[] = [];
  for (const codigo of lista) {
    const carga = porCodigo.get(codigo);
    if (!carga) faltanCargar.push(codigo);
    else if (carga.estado === 'entregado') coinciden.push(codigo);
  }
  const noEntregados = cargas.filter((c) => c.estado !== 'entregado' && c.estado !== 'devuelto' && (!c.codigo || lista.has(c.codigo)));
  const fueraDeLista = cargas.filter((c) => !c.codigo || !lista.has(c.codigo));
  return { coinciden, faltanCargar, noEntregados, fueraDeLista: fueraDeLista.filter((c) => !noEntregados.includes(c)) };
}

/** Saca los códigos de un texto pegado o de las celdas de un Excel/CSV. */
export function extraerCodigos(texto: string): string[] {
  const vistos = new Set<string>();
  for (const m of texto.matchAll(/(?<![\dA-Za-z])\d{8,20}(?![\dA-Za-z])/g)) vistos.add(m[0]);
  return [...vistos];
}
