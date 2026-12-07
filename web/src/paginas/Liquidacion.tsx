import { useMemo, useState, type FormEvent } from 'react';
import {
  adelantosEntre,
  cargasEntre,
  colectasEntre,
  descargarCsv,
  nombreDe,
  pagosDeSemana,
  perfiles,
  tarifasDeTodos,
  tarifasLogistica,
  useDatos,
} from '../lib/api';
import { mensajeError, supabase } from '../lib/supabase';
import { diaDeCobro, fechaCorta, hoy, liquidar, pesos, rango } from '../shared';
import { Estado_, Kpi, Periodos } from '../ui/comun';

export function Liquidacion() {
  const [fecha, setFecha] = useState(hoy());
  const [desde, hasta] = rango('semana', fecha);
  const { datos, error, cargando, recargar } = useDatos(async () => {
    const [equipo, cargas, colectas, adelantos, pagos, tarifas, logistica] = await Promise.all([
      perfiles(),
      cargasEntre(desde, hasta),
      colectasEntre(desde, hasta),
      adelantosEntre(desde, hasta),
      pagosDeSemana(desde),
      tarifasDeTodos(),
      tarifasLogistica(),
    ]);
    return { equipo, cargas, colectas, adelantos, pagos, tarifas, logistica };
  }, [desde, hasta]);

  const [editTarifas, setEditTarifas] = useState<{ corto: string; largo: string; sabado: string } | null>(null);
  const [adelanto, setAdelanto] = useState({ repartidor: '', monto: '', quien: 'admin', fecha: hoy(), nota: '' });

  const filas = useMemo(() => {
    if (!datos) return [];
    return datos.equipo
      .map((p) => {
        const cargas = datos.cargas.filter((c) => c.repartidor_id === p.id);
        const colectas = datos.colectas.filter((c) => c.repartidor_id === p.id);
        const adelantos = datos.adelantos.filter((a) => a.repartidor_id === p.id);
        const tarifas = datos.tarifas.get(p.id) ?? { corto: 0, largo: 0, sabado: 0 };
        const l = liquidar(cargas, tarifas, colectas, adelantos);
        const particulares = cargas.filter((c) => c.estado === 'entregado' && c.tipo === 'particular').length;
        const pago = datos.pagos.find((x) => x.repartidor_id === p.id);
        const actividad = cargas.length + colectas.length + adelantos.length;
        return { p, l, particulares, tarifas, pago, actividad };
      })
      .filter((f) => f.actividad > 0 || f.pago);
  }, [datos]);

  const totales = useMemo(() => {
    if (!datos) return null;
    // Lo que paga la logística: todos los entregados de la semana con sus tarifas,
    // menos los adelantos que dio ella directamente.
    const bruto = liquidar(datos.cargas, datos.logistica).subtotal;
    const adelantosLogistica = datos.adelantos
      .filter((a) => a.quien_dio === 'logistica')
      .reduce((s, a) => s + Number(a.monto), 0);
    const tePaga = bruto - adelantosLogistica;
    const pagas = filas.reduce((s, f) => s + f.l.aPagar, 0);
    const sinTarifa = !datos.logistica.corto && !datos.logistica.largo;
    return { tePaga, pagas, queda: tePaga - pagas, sinTarifa };
  }, [datos, filas]);

  async function guardarTarifasLogistica() {
    if (!editTarifas) return;
    const n = (t: string) => Number(t.replace(/[^\d]/g, '') || 0);
    const { error: e } = await supabase
      .from('tarifas_logistica')
      .update({ corto: n(editTarifas.corto), largo: n(editTarifas.largo), sabado: n(editTarifas.sabado) })
      .eq('id', 1);
    if (e) return alert(mensajeError(e));
    setEditTarifas(null);
    recargar();
  }

  async function marcarPagado(repartidorId: string, monto: number) {
    const { error: e } = await supabase.from('pagos').upsert({ repartidor_id: repartidorId, semana_inicio: desde, monto, pagado_en: new Date().toISOString() });
    if (e) return alert(mensajeError(e));
    recargar();
  }

  async function deshacerPago(id: string) {
    if (!confirm('¿Deshacer el pago de esta semana?')) return;
    const { error: e } = await supabase.from('pagos').delete().eq('id', id);
    if (e) return alert(mensajeError(e));
    recargar();
  }

  async function registrarAdelanto(ev: FormEvent) {
    ev.preventDefault();
    const monto = Number(adelanto.monto.replace(/[^\d]/g, '') || 0);
    if (!adelanto.repartidor || !monto) return;
    const { error: e } = await supabase.from('adelantos').insert({
      repartidor_id: adelanto.repartidor,
      monto,
      quien_dio: adelanto.quien,
      fecha: adelanto.fecha,
      nota: adelanto.nota.trim(),
    });
    if (e) return alert(mensajeError(e));
    setAdelanto((a) => ({ ...a, monto: '', nota: '' }));
    recargar();
  }

  async function borrarAdelanto(id: string) {
    if (!confirm('¿Borrar este adelanto?')) return;
    const { error: e } = await supabase.from('adelantos').delete().eq('id', id);
    if (e) return alert(mensajeError(e));
    recargar();
  }

  function exportar() {
    descargarCsv(`liquidacion-${desde}.csv`, [
      ['Repartidor', 'Cortos', 'Largos', 'Sábado', 'Particulares (incl.)', 'Colectas', 'Subtotal', 'Adelantos', 'A pagar', 'Pagado'],
      ...filas.map((f) => [
        nombreDe(f.p),
        f.l.cortos,
        f.l.largos,
        f.l.sabado,
        f.particulares,
        f.l.importeColectas,
        f.l.subtotal,
        f.l.adelantos,
        f.l.aPagar,
        f.pago ? `Sí (${f.pago.monto})` : 'No',
      ]),
    ]);
  }

  const porId = new Map((datos?.equipo ?? []).map((p) => [p.id, p]));
  const log = datos?.logistica;

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Liquidación semanal</h1>
          <p className="sub">
            Semana del {fechaCorta(desde)} al {fechaCorta(hasta)} · se cobra el {fechaCorta(diaDeCobro(desde))}. Cuentan los entregados según la fecha de retiro.
          </p>
        </div>
        <button className="boton" onClick={exportar} disabled={filas.length === 0}>Exportar a Excel</button>
      </div>

      <div className="tarjeta filtros">
        <Periodos periodo="semana" fecha={fecha} onFecha={setFecha} />
      </div>
      <Estado_ cargando={cargando && !datos} error={error} />

      {totales && (
        <div className="kpis">
          <Kpi t={`Te paga ${log?.nombre ?? 'la logística'}`} v={totales.sinTarifa ? '—' : pesos(totales.tePaga)} tipo="oscuro" nota={totales.sinTarifa ? 'Cargá sus tarifas abajo' : 'Menos sus adelantos'} />
          <Kpi t="Pagás al equipo" v={pesos(totales.pagas)} nota="Menos adelantos ya dados" />
          <Kpi t="Te queda" v={totales.sinTarifa ? '—' : pesos(totales.queda)} tipo="verde" nota="Diferencia de la semana" />
        </div>
      )}

      <section className="tarjeta tabla">
        <h2>Por repartidor</h2>
        <table style={{ minWidth: 900 }}>
          <thead>
            <tr>
              <th>Repartidor</th><th>Cortos</th><th>Largos</th><th>De sábado</th><th>Partic. (incl.)</th><th>Colectas</th><th>Subtotal</th><th>Adelantos</th><th>A pagar</th><th>Estado</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => {
              const sinTarifas = !f.tarifas.corto && !f.tarifas.largo;
              return (
                <tr key={f.p.id}>
                  <td style={{ fontWeight: 600 }}>
                    {nombreDe(f.p)}
                    {sinTarifas && <div style={{ fontSize: 12, color: 'var(--ambar)', fontWeight: 400 }}>no cargó sus tarifas</div>}
                  </td>
                  <td>{f.l.cortos}</td>
                  <td>{f.l.largos}</td>
                  <td>{f.l.sabado}</td>
                  <td>{f.particulares}</td>
                  <td>{pesos(f.l.importeColectas)}</td>
                  <td>{pesos(f.l.subtotal)}</td>
                  <td style={{ color: f.l.adelantos ? 'var(--naranja)' : 'var(--gris)' }}>{f.l.adelantos ? `− ${pesos(f.l.adelantos)}` : '—'}</td>
                  <td style={{ fontWeight: 700 }}>{pesos(f.l.aPagar)}</td>
                  <td>
                    {f.pago ? (
                      <span>
                        <span className="pildora p-entregado">Pagado {pesos(f.pago.monto)}</span>{' '}
                        <button className="enlace" style={{ fontSize: 12 }} onClick={() => deshacerPago(f.pago!.id)}>deshacer</button>
                      </span>
                    ) : (
                      <button className="boton borde chico" onClick={() => marcarPagado(f.p.id, f.l.aPagar)}>Marcar pagado</button>
                    )}
                  </td>
                </tr>
              );
            })}
            {filas.length === 0 && (
              <tr><td colSpan={10} className="vacio">Sin movimientos esta semana</td></tr>
            )}
          </tbody>
        </table>
      </section>

      <div className="dos-columnas">
        <section className="tarjeta principal">
          <h2>Adelantos de la semana</h2>
          <form className="filtros" onSubmit={registrarAdelanto} style={{ borderBottom: '1px solid var(--borde-suave)' }}>
            <select className="campo" aria-label="Repartidor" value={adelanto.repartidor} onChange={(e) => setAdelanto({ ...adelanto, repartidor: e.target.value })} required>
              <option value="">¿A quién?</option>
              {(datos?.equipo ?? []).filter((p) => p.activo).map((p) => <option key={p.id} value={p.id}>{nombreDe(p)}</option>)}
            </select>
            <input className="campo" style={{ width: 120 }} placeholder="$ monto" aria-label="Monto" inputMode="numeric" value={adelanto.monto} onChange={(e) => setAdelanto({ ...adelanto, monto: e.target.value })} required />
            <select className="campo" aria-label="Quién lo dio" value={adelanto.quien} onChange={(e) => setAdelanto({ ...adelanto, quien: e.target.value })}>
              <option value="admin">Lo di yo</option>
              <option value="logistica">Lo dio la logística</option>
            </select>
            <input className="campo" type="date" aria-label="Fecha" value={adelanto.fecha} onChange={(e) => setAdelanto({ ...adelanto, fecha: e.target.value })} />
            <input className="campo" style={{ flex: '1 1 140px' }} placeholder="Nota (opcional)" aria-label="Nota" value={adelanto.nota} onChange={(e) => setAdelanto({ ...adelanto, nota: e.target.value })} />
            <button className="boton primario">+ Registrar adelanto</button>
          </form>
          <div className="relleno" style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {(datos?.adelantos ?? []).map((a) => (
              <div key={a.id} style={{ flex: '1 1 260px', border: '1px solid var(--borde-suave)', borderRadius: 10, padding: '10px 12px', fontSize: 14, display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <span>
                  <b>{nombreDe(porId.get(a.repartidor_id))}</b> · {fechaCorta(a.fecha)} · {pesos(a.monto)}{' '}
                  <span style={{ color: 'var(--gris)' }}>· {a.quien_dio === 'logistica' ? 'lo dio la logística' : 'lo diste vos'}{a.nota ? ` · ${a.nota}` : ''}</span>
                </span>
                <button className="enlace" aria-label="Borrar adelanto" onClick={() => borrarAdelanto(a.id)}>×</button>
              </div>
            ))}
            {(datos?.adelantos ?? []).length === 0 && <div className="vacio" style={{ width: '100%' }}>Sin adelantos esta semana</div>}
          </div>
        </section>

        <section className="tarjeta lateral">
          <h2>Tarifas de {log?.nombre ?? 'la logística'} (lo que te pagan a vos)</h2>
          <div className="form">
            {editTarifas ? (
              <>
                <div className="fila-form" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
                  {(['corto', 'largo', 'sabado'] as const).map((k) => (
                    <label key={k} className="etiqueta">
                      {k === 'sabado' ? 'Sábado' : k === 'corto' ? 'Corto' : 'Largo'}
                      <input className="campo" inputMode="numeric" value={editTarifas[k]} onChange={(e) => setEditTarifas({ ...editTarifas, [k]: e.target.value })} />
                    </label>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="boton" onClick={() => setEditTarifas(null)}>Cancelar</button>
                  <button className="boton primario" onClick={guardarTarifasLogistica}>Guardar</button>
                </div>
              </>
            ) : (
              <>
                <div style={{ fontSize: 14 }}>
                  Corto {pesos(log?.corto ?? 0)} · Largo {pesos(log?.largo ?? 0)} · Sábado {pesos(log?.sabado ?? 0)}
                </div>
                <button
                  className="boton borde"
                  onClick={() => setEditTarifas({ corto: String(log?.corto ?? ''), largo: String(log?.largo ?? ''), sabado: String(log?.sabado ?? '') })}
                >
                  Cambiar tarifas
                </button>
              </>
            )}
            <p style={{ fontSize: 12, color: 'var(--gris)', margin: 0 }}>Las tarifas de cada repartidor las carga cada uno desde la app, en "Mi plata".</p>
          </div>
        </section>
      </div>
    </>
  );
}
