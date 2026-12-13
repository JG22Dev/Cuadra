// Ticket / hoja de control de un repartidor: cantidades por zona y el detalle de cada envío.
// Se abre en una pestaña lista para imprimir o "Guardar como PDF", y queda guardado en el historial.
import { fechaCorta, fechaLarga, hoy, type Carga } from '../shared';
import { supabase } from './supabase';

export interface Cantidades {
  corto: number;
  largo: number;
  xl: number;
  total: number;
}

export function contarZonas(cargas: Carga[]): Cantidades {
  const r = { corto: 0, largo: 0, xl: 0, total: cargas.length };
  for (const c of cargas) {
    if (c.tipo === 'xl') r.xl++;
    else if (c.distancia === 'largo') r.largo++;
    else r.corto++;
  }
  return r;
}

export interface Ticket {
  id: number;
  creado_en: string;
  repartidor_id: string;
  fecha: string;
  cantidades: Cantidades;
  envios: string[];
  nota: string | null;
}

/** Guarda el ticket en el historial. Si falta la migración 009, igual se imprime (sin número). */
export async function guardarTicket(repartidorId: string, cargas: Carga[], nota = ''): Promise<number | null> {
  const fechas = cargas.map((c) => c.fecha_retiro).sort();
  const { data, error } = await supabase
    .from('tickets')
    .insert({ repartidor_id: repartidorId, fecha: fechas[0] ?? hoy(), cantidades: contarZonas(cargas), envios: cargas.map((c) => c.id), nota })
    .select('id')
    .single();
  if (error) return null;
  return (data as { id: number }).id;
}

export async function listarTickets(): Promise<Ticket[]> {
  const { data, error } = await supabase.from('tickets').select('*').order('id', { ascending: false }).limit(200);
  if (error) throw error;
  return data as Ticket[];
}

const esc = (t: unknown) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);

/** Abre el ticket en una pestaña nueva, listo para imprimir. */
export function abrirTicket(t: { numero: number | null; repartidor: string; cargas: Carga[]; nota?: string }, ventana?: Window | null) {
  const n = contarZonas(t.cargas);
  const fechas = [...new Set(t.cargas.map((c) => c.fecha_retiro))].sort();
  const dias = fechas.length > 1 ? `${fechaCorta(fechas[0])} al ${fechaCorta(fechas[fechas.length - 1])}` : fechas[0] ? fechaLarga(fechas[0]) : '';
  const zona = (c: Carga) => (c.tipo === 'xl' ? 'XL' : c.distancia === 'largo' ? 'Largo' : 'Corto');
  const filas = [...t.cargas]
    .sort(
      (a, b) =>
        zona(a).localeCompare(zona(b)) || (a.partido ?? '').localeCompare(b.partido ?? '') || (a.direccion ?? '').localeCompare(b.direccion ?? ''),
    )
    .map(
      (c, i) =>
        `<tr><td class="n">${i + 1}</td><td><b>${esc(c.direccion || 'Sin dirección')}</b><br><span class="g">${esc([c.localidad, c.partido].filter(Boolean).join(', '))}</span></td><td>${esc(c.codigo ?? '')}</td><td>${zona(c)}</td><td class="caja"></td></tr>`,
    )
    .join('');
  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Ticket ${t.numero ?? ''} · ${esc(t.repartidor)}</title>
<style>
  *{box-sizing:border-box} body{font-family:Arial,Helvetica,sans-serif;color:#1d222b;margin:0;background:#f3f4f6}
  .hoja{max-width:780px;margin:24px auto;background:#fff;border-top:10px solid #1f4fd1;padding:32px 40px;box-shadow:0 4px 20px rgba(0,0,0,.08)}
  h1{margin:0;font-size:28px;letter-spacing:.5px} .sub{color:#555;margin:4px 0 18px}
  h2{font-size:20px;margin:0 0 14px} table{width:100%;border-collapse:collapse}
  .res th{background:#f1f2f5;text-align:left;font-size:12px;padding:8px} .res td{padding:9px 8px;border-bottom:1px solid #eee;font-size:15px} .res td:last-child,.res th:last-child{text-align:right}
  .total td{font-weight:700;font-size:18px;border-top:2px solid #ddd;border-bottom:none}
  .det{margin-top:26px} .det th{font-size:11px;text-align:left;border-bottom:2px solid #ddd;padding:6px} .det td{font-size:12px;padding:6px;border-bottom:1px solid #eee;vertical-align:top}
  .n{color:#888;width:24px} .g{color:#666} .caja{width:28px} .caja:after{content:"";display:inline-block;width:14px;height:14px;border:1.5px solid #777;border-radius:3px}
  .firmas{display:flex;gap:40px;margin-top:40px} .firmas div{flex:1;border-top:1px solid #999;padding-top:6px;font-size:12px;color:#555;text-align:center}
  .botones{max-width:780px;margin:16px auto 0;display:flex;gap:8px;justify-content:flex-end}
  .botones button{font:600 14px Arial;padding:10px 16px;border-radius:8px;border:1px solid #ccd;background:#fff;cursor:pointer} .botones .p{background:#1f4fd1;color:#fff;border:none}
  @media print{body{background:#fff}.hoja{box-shadow:none;margin:0;max-width:none;padding:16px 8px}.botones{display:none}}
</style></head><body>
<div class="botones"><button onclick="window.close()">Cerrar</button><button class="p" onclick="window.print()">🖨 Imprimir / Guardar PDF</button></div>
<div class="hoja">
  <h1>CUADRA</h1>
  <div class="sub">Ticket ${t.numero ? String(t.numero).padStart(4, '0') : '(sin número)'} · emitido ${esc(fechaCorta(hoy()))}</div>
  <h2>${esc(t.repartidor)} <span style="font-weight:400;color:#666;font-size:15px">· ${esc(dias)}</span></h2>
  <table class="res"><thead><tr><th>Zona</th><th>Envíos</th></tr></thead><tbody>
    <tr><td>Corto</td><td>${n.corto}</td></tr><tr><td>Largo</td><td>${n.largo}</td></tr><tr><td>XL</td><td>${n.xl}</td></tr>
    <tr class="total"><td>Total de envíos</td><td>${n.total}</td></tr></tbody></table>
  ${t.nota ? `<p class="g">${esc(t.nota)}</p>` : ''}
  <table class="det"><thead><tr><th>#</th><th>Dirección</th><th>Código</th><th>Zona</th><th>✓</th></tr></thead><tbody>${filas}</tbody></table>
  <div class="firmas"><div>Entregó</div><div>Recibió (${esc(t.repartidor)})</div></div>
</div></body></html>`;
  const w = ventana ?? window.open('', '_blank');
  if (!w) return alert('El navegador bloqueó la ventana del ticket. Permití las ventanas emergentes para esta página.');
  w.document.write(html);
  w.document.close();
}
