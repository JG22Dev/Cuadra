import { useMemo, useState } from 'react';
import { cargasEntre, descargarCsv, nombreDe, perfiles, useDatos } from '../lib/api';
import { mensajeError, supabase } from '../lib/supabase';
import { ETIQUETA_ESTADO, ETIQUETA_TIPO, claveDireccion, fechaCorta, fechaLarga, hoy, hora, normalizar, rango, resumir, type Carga, type Estado, type Periodo, type Tipo } from '../shared';
import { Estado_, Kpi, PDistancia, PEstado, Periodos } from '../ui/comun';

const POR_PAGINA = 100;

export function Panel() {
  const [periodo, setPeriodo] = useState<Periodo>('dia');
  const [fecha, setFecha] = useState(hoy());
  const [repartidor, setRepartidor] = useState('');
  const [partido, setPartido] = useState('');
  const [tipo, setTipo] = useState<'' | Tipo>('');
  const [estado, setEstado] = useState<'' | Estado | 'no'>('');
  const [buscar, setBuscar] = useState('');
  const [pagina, setPagina] = useState(1);
  const [desde, hasta] = rango(periodo, fecha);

  const equipo = useDatos(perfiles, []);
  const { datos, error, cargando, recargar } = useDatos(() => cargasEntre(desde, hasta), [desde, hasta]);
  const cargas = useMemo(() => datos ?? [], [datos]);
  const porId = useMemo(() => new Map((equipo.datos ?? []).map((p) => [p.id, p])), [equipo.datos]);
  const partidos = useMemo(() => [...new Set(cargas.map((c) => c.partido).filter(Boolean))].sort(), [cargas]);

  const filtradas = useMemo(() => {
    const b = claveDireccion(buscar);
    return cargas.filter(
      (c) =>
        (!repartidor || c.repartidor_id === repartidor) &&
        (!partido || c.partido === partido) &&
        (!tipo || c.tipo === tipo) &&
        (!estado || (estado === 'no' ? c.estado !== 'entregado' : c.estado === estado)) &&
        (!b || claveDireccion(`${c.direccion} ${c.localidad}`).includes(b) || (c.codigo ?? '').includes(buscar.trim()) || normalizar(c.nota).includes(normalizar(buscar))),
    );
  }, [cargas, repartidor, partido, tipo, estado, buscar]);

  const r = resumir(filtradas);
  const porRepartidor = useMemo(() => {
    const m = new Map<string, Carga[]>();
    for (const c of filtradas) m.set(c.repartidor_id, [...(m.get(c.repartidor_id) ?? []), c]);
    return [...m.entries()]
      .map(([id, lista]) => ({ id, nombre: nombreDe(porId.get(id)), r: resumir(lista) }))
      .sort((a, b) => b.r.total - a.r.total);
  }, [filtradas, porId]);

  const visibles = filtradas.slice(0, pagina * POR_PAGINA);

  async function cambiarTipo(c: Carga, nuevo: Tipo) {
    const { error: e } = await supabase.from('cargas').update({ tipo: nuevo }).eq('id', c.id);
    if (e) return alert(/check/.test(e.message) ? 'Para usar XL falta correr la migración 005 en Supabase.' : mensajeError(e));
    recargar();
  }

  async function cambiarEstado(c: Carga, nuevo: Estado) {
    try {
      const { error: e } = await supabase
        .from('cargas')
        .update({ estado: nuevo, fecha_entrega: nuevo === 'entregado' ? c.fecha_entrega ?? hoy() : null })
        .eq('id', c.id);
      if (e) throw e;
      recargar();
    } catch (e) {
      alert(mensajeError(e));
    }
  }

  function exportar() {
    descargarCsv(`entregas-${desde}-a-${hasta}.csv`, [
      ['Fecha retiro', 'Hora carga', 'Repartidor', 'Dirección', 'Localidad', 'Partido', 'Tipo', 'Distancia', 'Estado', 'Fecha entrega', 'Intentos', 'Código', 'Nota'],
      ...filtradas.map((c) => [
        c.fecha_retiro,
        hora(c.creado_en),
        nombreDe(porId.get(c.repartidor_id)),
        c.direccion,
        c.localidad,
        c.partido,
        ETIQUETA_TIPO[c.tipo],
        c.distancia,
        ETIQUETA_ESTADO[c.estado],
        c.fecha_entrega ?? '',
        c.intentos,
        c.codigo ?? '',
        c.nota,
      ]),
    ]);
  }

  return (
    <>
      <div className="encabezado">
        <div>
          <div className="sub" style={{ marginTop: 0 }}>{fechaLarga(hoy())}</div>
          <h1>Panel del equipo</h1>
        </div>
        <button className="boton" onClick={exportar} disabled={filtradas.length === 0}>
          Exportar a Excel
        </button>
      </div>

      <div className="tarjeta filtros">
        <Periodos periodo={periodo} fecha={fecha} onPeriodo={(p) => { setPeriodo(p); setPagina(1); }} onFecha={(f) => { setFecha(f); setPagina(1); }} />
        <select className="campo" aria-label="Repartidor" value={repartidor} onChange={(e) => setRepartidor(e.target.value)}>
          <option value="">Todos los repartidores</option>
          {(equipo.datos ?? []).map((p) => (
            <option key={p.id} value={p.id}>{nombreDe(p)}</option>
          ))}
        </select>
        <select className="campo" aria-label="Partido" value={partido} onChange={(e) => setPartido(e.target.value)}>
          <option value="">Todos los partidos</option>
          {partidos.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
        <select className="campo" aria-label="Tipo" value={tipo} onChange={(e) => setTipo(e.target.value as '' | Tipo)}>
          <option value="">Flex, Turbo y particulares</option>
          <option value="flex">Solo Flex</option>
          <option value="turbo">Solo Turbo</option>
          <option value="particular">Solo particulares</option>
          <option value="xl">Solo XL</option>
        </select>
        <select className="campo" aria-label="Estado" value={estado} onChange={(e) => setEstado(e.target.value as '' | Estado | 'no')}>
          <option value="">Todos los estados</option>
          <option value="entregado">Entregados</option>
          <option value="no">No entregados</option>
          <option value="ausente">Ausentes</option>
          <option value="rechazado">Rechazados</option>
          <option value="devuelto">Devueltos</option>
        </select>
        <input className="campo" style={{ flex: '1 1 180px' }} placeholder="Buscar dirección o código…" aria-label="Buscar" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
      </div>

      <Estado_ cargando={cargando && !datos} error={error} />

      <div className="kpis">
        <Kpi t="Paquetes" v={r.total} />
        <Kpi t="Flex" v={r.flex + r.turbo} />
        <Kpi t="Particulares" v={r.particular} />
        <Kpi t="Turbo / XL" v={`${r.turbo} / ${r.xl}`} />
        <Kpi t="Cortos / Largos" v={<><span style={{ color: 'var(--azul)' }}>{r.cortos}</span> / <span style={{ color: 'var(--naranja)' }}>{r.largos}</span></>} />
        <Kpi t="No entregados" v={r.noEntregados} tipo="ambar" />
      </div>

      <section className="tarjeta tabla">
        <h2>Por repartidor</h2>
        <table style={{ minWidth: 640 }}>
          <thead>
            <tr><th>Repartidor</th><th>Flex</th><th>Turbo</th><th>XL</th><th>Particulares</th><th>Cortos</th><th>Largos</th><th>Entregados</th><th>No entregados</th></tr>
          </thead>
          <tbody>
            {porRepartidor.map((p) => (
              <tr key={p.id}>
                <td style={{ fontWeight: 600 }}>{p.nombre}</td>
                <td>{p.r.flex}</td>
                <td>{p.r.turbo}</td>
                <td>{p.r.xl}</td>
                <td>{p.r.particular}</td>
                <td>{p.r.cortos}</td>
                <td>{p.r.largos}</td>
                <td>{p.r.entregados}</td>
                <td>{p.r.noEntregados}</td>
              </tr>
            ))}
            {porRepartidor.length === 0 && (
              <tr><td colSpan={9} className="vacio">Sin cargas en este período</td></tr>
            )}
          </tbody>
        </table>
      </section>

      <section className="tarjeta tabla">
        <h2>Entregas ({filtradas.length})</h2>
        <table style={{ minWidth: 860 }}>
          <thead>
            <tr><th>{periodo === 'dia' ? 'Hora' : 'Fecha'}</th><th>Repartidor</th><th>Dirección</th><th>Partido</th><th>Tipo</th><th>Distancia</th><th>Estado</th><th>Cambiar</th></tr>
          </thead>
          <tbody>
            {visibles.map((c) => (
              <tr key={c.id}>
                <td style={{ color: 'var(--gris)', whiteSpace: 'nowrap' }}>{periodo === 'dia' ? hora(c.creado_en) : fechaCorta(c.fecha_retiro)}</td>
                <td style={{ fontWeight: 600 }}>{nombreDe(porId.get(c.repartidor_id))}</td>
                <td>
                  {c.direccion}
                  {c.localidad ? `, ${c.localidad}` : ''}
                  {c.nota && <div style={{ fontSize: 12, color: 'var(--gris)' }}>{c.nota}</div>}
                </td>
                <td>{c.partido}</td>
                <td>
                  <select className="campo" style={{ minHeight: 32 }} aria-label="Tipo de envío" value={c.tipo} onChange={(e) => cambiarTipo(c, e.target.value as Tipo)}>
                    {(['flex', 'turbo', 'xl', 'particular'] as Tipo[]).map((t) => (
                      <option key={t} value={t}>{ETIQUETA_TIPO[t]}</option>
                    ))}
                  </select>
                </td>
                <td><PDistancia d={c.distancia} /></td>
                <td><PEstado e={c.estado} /></td>
                <td>
                  <select className="campo" style={{ minHeight: 32 }} aria-label="Cambiar estado" value={c.estado} onChange={(e) => cambiarEstado(c, e.target.value as Estado)}>
                    {(['entregado', 'ausente', 'rechazado', 'pendiente', 'devuelto'] as Estado[]).map((e) => (
                      <option key={e} value={e}>{ETIQUETA_ESTADO[e]}</option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
            {filtradas.length === 0 && !cargando && (
              <tr><td colSpan={8} className="vacio">No hay entregas con estos filtros</td></tr>
            )}
          </tbody>
        </table>
        {visibles.length < filtradas.length && (
          <div style={{ padding: 12, textAlign: 'center' }}>
            <button className="boton" onClick={() => setPagina((p) => p + 1)}>Ver más</button>
          </div>
        )}
      </section>
    </>
  );
}
