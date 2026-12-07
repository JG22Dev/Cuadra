// Manejo de fechas en hora de Argentina, como texto AAAA-MM-DD (sin líos de zona horaria).

const ZONA = 'America/Argentina/Buenos_Aires';

/** Fecha de hoy en Argentina, AAAA-MM-DD. */
export function hoy(ahora: Date = new Date()): string {
  return ahora.toLocaleDateString('en-CA', { timeZone: ZONA });
}

function aDate(iso: string): Date {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d));
}

function aIso(fecha: Date): string {
  return fecha.toISOString().slice(0, 10);
}

export function sumarDias(iso: string, dias: number): string {
  const f = aDate(iso);
  f.setUTCDate(f.getUTCDate() + dias);
  return aIso(f);
}

/** 0 = domingo … 6 = sábado */
export function diaSemana(iso: string): number {
  return aDate(iso).getUTCDay();
}

export function esSabado(iso: string): boolean {
  return diaSemana(iso) === 6;
}

/** Lunes de la semana (la semana va de lunes a domingo). */
export function inicioSemana(iso: string): string {
  const dia = diaSemana(iso);
  const atras = dia === 0 ? 6 : dia - 1;
  return sumarDias(iso, -atras);
}

export function finSemana(iso: string): string {
  return sumarDias(inicioSemana(iso), 6);
}

/** Viernes siguiente al domingo de la semana: el día que paga la logística. */
export function diaDeCobro(iso: string): string {
  return sumarDias(finSemana(iso), 5);
}

export function inicioMes(iso: string): string {
  return iso.slice(0, 8) + '01';
}

export function finMes(iso: string): string {
  const [a, m] = iso.split('-').map(Number);
  return aIso(new Date(Date.UTC(a, m, 0)));
}

export type Periodo = 'dia' | 'semana' | 'mes';

/** Rango [desde, hasta] (inclusive) del período que contiene la fecha. */
export function rango(periodo: Periodo, iso: string): [string, string] {
  if (periodo === 'dia') return [iso, iso];
  if (periodo === 'semana') return [inicioSemana(iso), finSemana(iso)];
  return [inicioMes(iso), finMes(iso)];
}

/** Mueve la fecha un período para adelante (+1) o para atrás (-1). */
export function moverPeriodo(periodo: Periodo, iso: string, paso: number): string {
  if (periodo === 'dia') return sumarDias(iso, paso);
  if (periodo === 'semana') return sumarDias(iso, 7 * paso);
  const [a, m] = iso.split('-').map(Number);
  return aIso(new Date(Date.UTC(a, m - 1 + paso, 1)));
}

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const DIAS_LARGOS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** "jue 3/12" */
export function fechaCorta(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  return `${DIAS[diaSemana(iso)]} ${d}/${m}`;
}

/** "jueves 3 de diciembre" */
export function fechaLarga(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  return `${DIAS_LARGOS[diaSemana(iso)]} ${d} de ${MESES[m - 1]}`;
}

export function textoPeriodo(periodo: Periodo, iso: string): string {
  const [desde, hasta] = rango(periodo, iso);
  if (periodo === 'dia') return fechaLarga(iso);
  if (periodo === 'semana') return `${fechaCorta(desde)} – ${fechaCorta(hasta)}`;
  const [a, m] = iso.split('-').map(Number);
  return `${MESES[m - 1]} ${a}`;
}

/** Hora "16:42" en Argentina a partir de un timestamp ISO. */
export function hora(timestamp: string): string {
  return new Date(timestamp).toLocaleTimeString('es-AR', { timeZone: ZONA, hour: '2-digit', minute: '2-digit', hour12: false });
}
