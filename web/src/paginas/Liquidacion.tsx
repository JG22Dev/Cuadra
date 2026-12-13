import { useMemo, useState, type FormEvent } from 'react';
import {
  adelantosEntre,
  cargasEntre,
  colectasEntre,
  descargarCsv,
  nombreDe,
  pagosDeSemana,
  perfiles,
  tarifasAdmin,
  tarifasDeTodos,
  useDatos,
} from '../lib/api';
import { mensajeError, supabase } from '../lib/supabase';
import { diaDeCobro, ETIQUETA_EXTRA, ETIQUETA_QUIEN_PAGA, fechaCorta, hoy, liquidar, pesos, rango, tarifaDeZona } from '../shared';
import { Estado_, Kpi, Periodos } from '../ui/comun';

const NOMBRE_TARIFA = { caba: 'CABA', corto: 'Corto', largo: 'Largo', xl: 'XL', sabado: 'Sáb.' } as const;

export function Liquidacion() {
  const [fecha, setFecha] = useState(hoy());
  const [desde, hasta] = rango('semana', fecha);
  const { datos, error, cargando, recargar } = useDatos(async () => {
    const [equipo, cargas, colectas, adelantos, pagos, tarifas, mias] = await Promise.all([
      perfiles(),
      cargasEntre(desde, hasta),
      colectasEntre(desde, hasta),
      adelantosEntre(desde, hasta),
      pagosDeSemana(desde),
      tarifasDeTodos(),
      tarifasAdmin(),
    ]);
    return { equipo, cargas, colectas, adelantos, pagos, tarifas, mias };
  }, [desde, hasta]);

  // Tarifas que fijás vos para un repartidor (lo que le pagás). id = repartidor que estás editando.
  const [editTarifas, setEditTarifas] = useState<{ id: string; corto: string; largo: string; sabado: string; caba: string; xl: string } | null>(null);
  const [adelanto, setAdelanto] = useState({ repartidor: '', monto: '', fecha: hoy(), nota: '' });
  const [colecta, setColecta] = useState({ repartidor: '', lugar: '', cantidad: '', monto: '', fecha: hoy() });

  const filas = useMemo(() => {
    if (!datos) return [];
    return datos.equipo
      .map((p) => {
        const cargas = datos.cargas.filter((c) => c.repartidor_id === p.id);
        const colectas = datos.colectas.filter((c) => c.repartidor_id === p.id);
        const adelantos = datos.adelantos.filter((a) => a.repartidor_id === p.id);
        const deEl = datos.tarifas.get(p.id) ?? { corto: 0, largo: 0, sabado: 0, caba: 0, xl: 0 };
        const mias = datos.mias.get(p.id) ?? null;
        // Se paga con TUS tarifas; si todavía no le cargaste, con las que puso él.
        const tarifas = mias ?? deEl;
        const distintas = Boolean(
          mias && (mias.corto !== deEl.corto || mias.largo !== deEl.largo || mias.sabado !== deEl.sabado) && (deEl.corto || deEl.largo),
        );
        const l = liquidar(cargas, tarifas, colectas, adelantos);
        const particulares = cargas.filter((c) => c.estado === 'entregado' && c.tipo === 'particular').length;
        const pago = datos.pagos.find((x) => x.repartidor_id === p.id);
        const actividad = cargas.length + colectas.length + adelantos.length;
        return { p, l, particulares, tarifas, deEl, mias, distintas, pago, actividad };
      })
      .filter((f) => f.actividad > 0 || f.pago || (f.p.activo && f.p.rol === 'repartidor'));
  }, [datos]);

  const totales = useMemo(() => {
    if (!datos) return null;
    const pagas = filas.reduce((s, f) => s + f.l.aPagar, 0);
    const pagado = filas.reduce((s, f) => s + (f.pago ? Number(f.pago.monto) : 0), 0);
    const paquetes = filas.reduce((s, f) => s + f.l.cabas + f.l.cortos + f.l.largos + f.l.xls + f.l.sabado, 0);
    return { pagas, pagado, falta: Math.max(0, pagas - pagado), paquetes };
  }, [datos, filas]);

  async function guardarMisTarifas() {
    if (!editTarifas) return;
    const n = (t: string) => Number(t.replace(/[^\d]/g, '') || 0);
    const { error: e } = await supabase.from('tarifas_admin').upsert({
      repartidor_id: editTarifas.id,
      corto: n(editTarifas.corto),
      largo: n(editTarifas.largo),
      sabado: n(editTarifas.sabado),
      caba: n(editTarifas.caba),
      xl: n(editTarifas.xl),
      actualizado_en: new Date().toISOString(),
    });
    if (e) {
      return alert(
        /tarifas_admin/.test(e.message)
          ? 'Falta un paso en Supabase: corré el archivo supabase/migrations/005_tarifas_admin_y_fotos.sql en el SQL Editor.'
          : /caba|xl/.test(e.message)
            ? 'Para los precios de CABA y XL falta correr la migración 010 en Supabase.'
            : mensajeError(e),
      );
    }
    setEditTarifas(null);
    recargar();
  }

  async function registrarColecta(ev: FormEvent) {
    ev.preventDefault();
    const monto = Number(colecta.monto.replace(/[^\d]/g, '') || 0);
    if (!colecta.repartidor || !colecta.lugar.trim()) return;
    const { error: e } = await supabase.from('colectas').insert({
      repartidor_id: colecta.repartidor,
      lugar: colecta.lugar.trim(),
      cantidad: Number(colecta.cantidad || 0),
      monto,
      fecha: colecta.fecha,
      quien_paga: 'admin',
      lo_pago_yo: true,
    });
    if (e) return alert(mensajeError(e));
    setColecta((c) => ({ ...c, lugar: '', cantidad: '', monto: '' }));
    recargar();
  }

  const [verNoMios, setVerNoMios] = useState(false);
  const noMios = (datos?.colectas ?? []).filter((c) => c.lo_pago_yo === false).length;

  async function decidirExtra(id: string, loPagoYo: boolean) {
    const { error: e } = await supabase.from('colectas').update({ lo_pago_yo: loPagoYo }).eq('id', id);
    if (e) return alert(/lo_pago_yo/.test(e.message) ? 'Falta correr la migración 005 en Supabase.' : mensajeError(e));
    recargar();
  }

  async function borrarColecta(id: string) {
    if (!confirm('¿Borrar este extra?')) return;
    const { error: e } = await supabase.from('colectas').delete().eq('id', id);
    if (e) return alert(mensajeError(e));
    recargar();
  }

  async function marcarPagado(repartidorId: string, monto: number) {
    const { error: e } = await supabase
      .from('pagos')
      .upsert({ repartidor_id: repartidorId, semana_inicio: desde, monto, pagado_en: new Date().toISOString() });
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
      quien_dio: 'admin',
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
      [
        'Repartidor',
        'CABA',
        'Cortos',
        'Largos',
        'XL',
        'Sábado',
        'Particulares (incl.)',
        'Extras que pagás',
        'Subtotal',
        'Adelantos',
        'A pagar',
        'Pagado',
      ],
      ...filas.map((f) => [
        nombreDe(f.p),
        f.l.cabas,
        f.l.cortos,
        f.l.largos,
        f.l.xls,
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

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Liquidación semanal</h1>
          <p className="sub">
            Semana del {fechaCorta(desde)} al {fechaCorta(hasta)} · se cobra el {fechaCorta(diaDeCobro(desde))}. Cuentan los entregados según la fecha
            de retiro.
          </p>
        </div>
        <button className="boton" onClick={exportar} disabled={filas.length === 0}>
          Exportar a Excel
        </button>
      </div>

      <div className="tarjeta filtros">
        <Periodos periodo="semana" fecha={fecha} onFecha={setFecha} />
      </div>
      <Estado_ cargando={cargando && !datos} error={error} />

      {totales && (
        <div className="kpis">
          <Kpi t="Pagás al equipo" v={pesos(totales.pagas)} tipo="oscuro" nota="Ya descontados los adelantos" />
          <Kpi t="Ya pagado" v={pesos(totales.pagado)} tipo="verde" nota="Marcado como pagado" />
          <Kpi t="Falta pagar" v={pesos(totales.falta)} nota={`${totales.paquetes} paquetes entregados en la semana`} />
        </div>
      )}

      <section className="tarjeta tabla">
        <h2>Por repartidor</h2>
        <table style={{ minWidth: 900 }}>
          <thead>
            <tr>
              <th>Repartidor</th>
              <th>Tarifa (CABA / corto / largo / XL / sáb.)</th>
              <th>CABA</th>
              <th>Cortos</th>
              <th>Largos</th>
              <th>XL</th>
              <th>De sábado</th>
              <th>Partic. (incl.)</th>
              <th>Extras tuyos</th>
              <th>Subtotal</th>
              <th>Adelantos</th>
              <th>A pagar</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => {
              const sinTarifas = !f.tarifas.corto && !f.tarifas.largo;
              const editando = editTarifas?.id === f.p.id;
              return (
                <tr key={f.p.id}>
                  <td style={{ fontWeight: 600 }}>{nombreDe(f.p)}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {editando && editTarifas ? (
                      <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                        {(['caba', 'corto', 'largo', 'xl', 'sabado'] as const).map((k) => (
                          <input
                            key={k}
                            className="campo"
                            style={{ width: 70, minHeight: 32 }}
                            aria-label={NOMBRE_TARIFA[k]}
                            placeholder={NOMBRE_TARIFA[k]}
                            title={
                              k === 'caba'
                                ? 'Si lo dejás vacío, CABA se paga como Corto'
                                : k === 'xl'
                                  ? 'Si lo dejás vacío, XL se paga como Largo'
                                  : undefined
                            }
                            inputMode="numeric"
                            value={editTarifas[k]}
                            onChange={(e) => setEditTarifas({ ...editTarifas, [k]: e.target.value })}
                          />
                        ))}
                        <button className="boton primario chico" onClick={guardarMisTarifas}>
                          Guardar
                        </button>
                        <button className="enlace" onClick={() => setEditTarifas(null)}>
                          cancelar
                        </button>
                      </span>
                    ) : (
                      <span>
                        {sinTarifas ? (
                          <span style={{ color: 'var(--ambar)' }}>sin tarifa</span>
                        ) : (
                          (['caba', 'corto', 'largo', 'xl', 'sabado'] as const)
                            .map((k) => pesos(k === 'sabado' ? f.tarifas.sabado : tarifaDeZona(f.tarifas, k)))
                            .join(' / ')
                        )}{' '}
                        <button
                          className="enlace"
                          style={{ fontSize: 12 }}
                          onClick={() =>
                            setEditTarifas({
                              id: f.p.id,
                              corto: String(f.tarifas.corto || ''),
                              largo: String(f.tarifas.largo || ''),
                              sabado: String(f.tarifas.sabado || ''),
                              caba: String(f.tarifas.caba || ''),
                              xl: String(f.tarifas.xl || ''),
                            })
                          }
                        >
                          cambiar
                        </button>
                        <div style={{ fontSize: 12, color: f.distintas ? 'var(--naranja)' : 'var(--gris)' }}>
                          {f.mias
                            ? f.distintas
                              ? `Él puso ${pesos(f.deEl.corto)} / ${pesos(f.deEl.largo)} / ${pesos(f.deEl.sabado)}`
                              : 'Fijada por vos'
                            : sinTarifas
                              ? 'Ponele la tarifa'
                              : 'La que puso él en la app'}
                        </div>
                      </span>
                    )}
                  </td>
                  <td>{f.l.cabas}</td>
                  <td>{f.l.cortos}</td>
                  <td>{f.l.largos}</td>
                  <td>{f.l.xls}</td>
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
                        <button className="enlace" style={{ fontSize: 12 }} onClick={() => deshacerPago(f.pago!.id)}>
                          deshacer
                        </button>
                      </span>
                    ) : (
                      <button className="boton borde chico" onClick={() => marcarPagado(f.p.id, f.l.aPagar)}>
                        Marcar pagado
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
            {filas.length === 0 && (
              <tr>
                <td colSpan={11} className="vacio">
                  Sin movimientos esta semana
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      <div className="dos-columnas">
        <section className="tarjeta principal">
          <h2>Adelantos de la semana</h2>
          <form className="filtros" onSubmit={registrarAdelanto} style={{ borderBottom: '1px solid var(--borde-suave)' }}>
            <select
              className="campo"
              aria-label="Repartidor"
              value={adelanto.repartidor}
              onChange={(e) => setAdelanto({ ...adelanto, repartidor: e.target.value })}
              required
            >
              <option value="">¿A quién?</option>
              {(datos?.equipo ?? [])
                .filter((p) => p.activo)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {nombreDe(p)}
                  </option>
                ))}
            </select>
            <input
              className="campo"
              style={{ width: 120 }}
              placeholder="$ monto"
              aria-label="Monto"
              inputMode="numeric"
              value={adelanto.monto}
              onChange={(e) => setAdelanto({ ...adelanto, monto: e.target.value })}
              required
            />
            <input
              className="campo"
              type="date"
              aria-label="Fecha"
              value={adelanto.fecha}
              onChange={(e) => setAdelanto({ ...adelanto, fecha: e.target.value })}
            />
            <input
              className="campo"
              style={{ flex: '1 1 140px' }}
              placeholder="Nota (opcional)"
              aria-label="Nota"
              value={adelanto.nota}
              onChange={(e) => setAdelanto({ ...adelanto, nota: e.target.value })}
            />
            <button className="boton primario">+ Registrar adelanto</button>
          </form>
          <div className="relleno" style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {(datos?.adelantos ?? []).map((a) => (
              <div
                key={a.id}
                style={{
                  flex: '1 1 260px',
                  border: '1px solid var(--borde-suave)',
                  borderRadius: 10,
                  padding: '10px 12px',
                  fontSize: 14,
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <span>
                  <b>{nombreDe(porId.get(a.repartidor_id))}</b> · {fechaCorta(a.fecha)} · {pesos(a.monto)}{' '}
                  {a.nota ? <span style={{ color: 'var(--gris)' }}>· {a.nota}</span> : null}
                </span>
                <button className="enlace" aria-label="Borrar adelanto" onClick={() => borrarAdelanto(a.id)}>
                  ×
                </button>
              </div>
            ))}
            {(datos?.adelantos ?? []).length === 0 && (
              <div className="vacio" style={{ width: '100%' }}>
                Sin adelantos esta semana
              </div>
            )}
          </div>
        </section>

        <section className="tarjeta lateral">
          <h2>Extras de la semana</h2>
          <p style={{ fontSize: 13, color: 'var(--gris)', margin: 0, padding: '12px 16px 0' }}>
            Colectas, depósito, viajes… Los cargan ellos desde la app. Vos decidís cuáles pagás: solo esos se suman a la liquidación.
          </p>
          <div className="relleno" style={{ display: 'grid', gap: 8 }}>
            {[...(datos?.colectas ?? [])]
              .filter((c) => verNoMios || c.lo_pago_yo !== false)
              .sort((a, b) => Number(a.lo_pago_yo !== null) - Number(b.lo_pago_yo !== null))
              .map((c) => (
                <div
                  key={c.id}
                  style={{
                    border: '1px solid var(--borde-suave)',
                    borderLeft: c.lo_pago_yo === null ? '4px solid var(--ambar)' : undefined,
                    borderRadius: 10,
                    padding: '8px 12px',
                    fontSize: 14,
                    display: 'grid',
                    gap: 6,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <span>
                      <b>{nombreDe(porId.get(c.repartidor_id))}</b> · {ETIQUETA_EXTRA[c.tipo ?? 'colecta']} · {c.lugar}
                    </span>
                    <b>{pesos(c.monto)}</b>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--gris)' }}>
                    {fechaCorta(c.fecha)}
                    {c.cantidad ? ` · ${c.cantidad} ${c.tipo === 'deposito' ? 'h' : 'paq.'}` : ''} · Dice que paga:{' '}
                    {ETIQUETA_QUIEN_PAGA[c.quien_paga ?? 'admin']} ·{' '}
                    {c.cobrado ? 'ya cobrado' : c.cobro_estimado ? `lo cobra el ${fechaCorta(c.cobro_estimado)}` : 'sin cobrar'}
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <button className={c.lo_pago_yo === true ? 'boton primario chico' : 'boton borde chico'} onClick={() => decidirExtra(c.id, true)}>
                      Lo pago yo
                    </button>
                    <button
                      className={c.lo_pago_yo === false ? 'boton primario chico' : 'boton borde chico'}
                      onClick={() => decidirExtra(c.id, false)}
                    >
                      No me corresponde
                    </button>
                    {c.lo_pago_yo === null && <span style={{ fontSize: 12, color: 'var(--ambar)' }}>sin revisar</span>}
                    <span style={{ flex: 1 }} />
                    <button className="enlace" aria-label="Borrar extra" onClick={() => borrarColecta(c.id)}>
                      borrar
                    </button>
                  </div>
                </div>
              ))}
            {(datos?.colectas ?? []).length === 0 && <div className="vacio">Sin extras esta semana</div>}
            {noMios > 0 && (
              <button className="enlace" style={{ fontSize: 13, justifySelf: 'start' }} onClick={() => setVerNoMios((v) => !v)}>
                {verNoMios ? 'Ocultar' : 'Ver'} {noMios === 1 ? 'el extra que no te corresponde' : `los ${noMios} extras que no te corresponden`}
              </button>
            )}
          </div>
          <details style={{ padding: '0 16px 16px' }}>
            <summary style={{ cursor: 'pointer', fontSize: 14, color: 'var(--azul)' }}>+ Anotar un extra que pagás vos</summary>
            <form className="form" onSubmit={registrarColecta} style={{ marginTop: 8 }}>
              <select
                className="campo"
                aria-label="Repartidor del extra"
                value={colecta.repartidor}
                onChange={(e) => setColecta({ ...colecta, repartidor: e.target.value })}
                required
              >
                <option value="">¿Quién lo hizo?</option>
                {(datos?.equipo ?? [])
                  .filter((p) => p.activo)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {nombreDe(p)}
                    </option>
                  ))}
              </select>
              <input
                className="campo"
                placeholder="Detalle (ej.: 2 horas en el depósito)"
                aria-label="Detalle"
                value={colecta.lugar}
                onChange={(e) => setColecta({ ...colecta, lugar: e.target.value })}
                required
              />
              <div className="fila-form" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
                <input
                  className="campo"
                  placeholder="Cantidad"
                  aria-label="Cantidad"
                  inputMode="numeric"
                  value={colecta.cantidad}
                  onChange={(e) => setColecta({ ...colecta, cantidad: e.target.value })}
                />
                <input
                  className="campo"
                  placeholder="$ monto"
                  aria-label="Monto del extra"
                  inputMode="numeric"
                  value={colecta.monto}
                  onChange={(e) => setColecta({ ...colecta, monto: e.target.value })}
                />
                <input
                  className="campo"
                  type="date"
                  aria-label="Fecha del extra"
                  value={colecta.fecha}
                  onChange={(e) => setColecta({ ...colecta, fecha: e.target.value })}
                />
              </div>
              <button className="boton primario">+ Anotar extra</button>
            </form>
          </details>
        </section>
      </div>
    </>
  );
}
