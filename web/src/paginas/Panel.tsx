import { useMemo, useState } from 'react';
import { cargasEntre, descargarCsv, nombreDe, perfiles, useDatos } from '../lib/api';
import { mensajeError, supabase } from '../lib/supabase';
import { useSesion } from '../lib/sesion';
import {
  ETIQUETA_ESTADO,
  ETIQUETA_TIPO,
  claveDireccion,
  fechaCorta,
  fechaLarga,
  hoy,
  hora,
  normalizar,
  rango,
  resumir,
  type Carga,
  type Estado,
  type Periodo,
  type Tipo,
  ETIQUETA_ZONA,
  ZONAS,
  type Distancia,
} from '../shared';
import { Estado_, Kpi, PDistancia, PEstado, Periodos } from '../ui/comun';
import { EditarCarga } from '../ui/EditarCarga';
import { abrirTicket, guardarTicket } from '../lib/ticket';
import { Miniatura, VisorFotos, useEnlacesFotos } from '../ui/VistaFoto';

const POR_PAGINA = 100;

export function Panel() {
  const [periodo, setPeriodo] = useState<Periodo>('dia');
  const [fecha, setFecha] = useState(hoy());
  const [repartidor, setRepartidor] = useState('');
  const [partido, setPartido] = useState('');
  const [zonaFiltro, setZonaFiltro] = useState<'' | Distancia>('');
  const [tipo, setTipo] = useState<'' | Tipo>('');
  const [estado, setEstado] = useState<'' | Estado | 'no'>('');
  const [buscar, setBuscar] = useState('');
  const [pagina, setPagina] = useState(1);
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [nuevoDia, setNuevoDia] = useState('');
  const [aQuien, setAQuien] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [desde, hasta] = rango(periodo, fecha);

  const equipo = useDatos(perfiles, []);
  const { perfil } = useSesion();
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
        (!zonaFiltro || c.distancia === zonaFiltro) &&
        (!estado || (estado === 'no' ? c.estado !== 'entregado' : c.estado === estado)) &&
        (!b ||
          claveDireccion(`${c.direccion} ${c.localidad}`).includes(b) ||
          (c.codigo ?? '').includes(buscar.trim()) ||
          normalizar(c.nota).includes(normalizar(buscar))),
    );
  }, [cargas, repartidor, partido, tipo, zonaFiltro, estado, buscar]);

  const r = resumir(filtradas);
  const porRepartidor = useMemo(() => {
    const m = new Map<string, Carga[]>();
    for (const c of filtradas) m.set(c.repartidor_id, [...(m.get(c.repartidor_id) ?? []), c]);
    return [...m.entries()].map(([id, lista]) => ({ id, nombre: nombreDe(porId.get(id)), r: resumir(lista) })).sort((a, b) => b.r.total - a.r.total);
  }, [filtradas, porId]);

  const visibles = filtradas.slice(0, pagina * POR_PAGINA);
  const enlaces = useEnlacesFotos(visibles.map((c) => c.foto_path));
  const miId = perfil?.id;
  const marcadasLista = filtradas.filter((c) => marcadas.has(c.id));
  const todasMarcadas = visibles.length > 0 && visibles.every((c) => marcadas.has(c.id));

  /** Cambia algo de todos los marcados de una vez. */
  async function enMasa(cambios: Partial<Carga>, que: string) {
    const ids = marcadasLista.map((c) => c.id);
    if (!confirm(`¿${que.charAt(0).toUpperCase() + que.slice(1)} los ${ids.length} envíos marcados?`)) return;
    setOcupado(true);
    try {
      for (let i = 0; i < ids.length; i += 200) {
        const { error: e } = await supabase
          .from('cargas')
          .update(cambios)
          .in('id', ids.slice(i, i + 200));
        if (e) throw e;
      }
      setMarcadas(new Set());
      recargar();
    } catch (e) {
      alert(mensajeError(e));
    } finally {
      setOcupado(false);
    }
  }

  const paraTicket = marcadasLista.length ? marcadasLista : filtradas;
  async function imprimirTicket() {
    const ids = [...new Set(paraTicket.map((c) => c.repartidor_id))];
    if (ids.length !== 1) return alert('El ticket es de un solo repartidor: elegilo en el filtro «Repartidor» (o marcá solo envíos de él).');
    const ventana = window.open('', '_blank');
    abrirTicket({ numero: await guardarTicket(ids[0], paraTicket), repartidor: nombreDe(porId.get(ids[0])), cargas: paraTicket }, ventana);
  }

  async function eliminarMarcadas() {
    const quienes = new Map<string, number>();
    for (const c of marcadasLista) quienes.set(nombreDe(porId.get(c.repartidor_id)), (quienes.get(nombreDe(porId.get(c.repartidor_id))) ?? 0) + 1);
    const detalle = [...quienes].map(([n, k]) => `${k} de ${n}`).join(', ');
    const entregados = marcadasLista.filter((c) => c.estado === 'entregado').length;
    if (
      !confirm(
        `¿Eliminar ${marcadasLista.length} envíos (${detalle})?${entregados ? `\n\nOjo: ${entregados} están como entregados y se descuentan de la liquidación.` : ''}\n\nNo se puede deshacer (queda anotado en Actividad).`,
      )
    )
      return;
    setOcupado(true);
    try {
      const ids = marcadasLista.map((c) => c.id);
      for (let i = 0; i < ids.length; i += 200) {
        const { error: e } = await supabase
          .from('cargas')
          .delete()
          .in('id', ids.slice(i, i + 200));
        if (e) throw e;
      }
      setMarcadas(new Set());
      recargar();
    } catch (e) {
      alert(mensajeError(e));
    } finally {
      setOcupado(false);
    }
  }
  const [editando, setEditando] = useState<Carga | null>(null);

  async function cambiarTipo(c: Carga, nuevo: Tipo) {
    const { error: e } = await supabase.from('cargas').update({ tipo: nuevo }).eq('id', c.id);
    if (e) return alert(/check/.test(e.message) ? 'No se pudo cambiar el tipo.' : mensajeError(e));
    recargar();
  }

  async function cambiarEstado(c: Carga, nuevo: Estado) {
    try {
      const { error: e } = await supabase
        .from('cargas')
        .update({ estado: nuevo, fecha_entrega: nuevo === 'entregado' ? (c.fecha_entrega ?? hoy()) : null })
        .eq('id', c.id);
      if (e) throw e;
      recargar();
    } catch (e) {
      alert(mensajeError(e));
    }
  }

  function exportar() {
    descargarCsv(`entregas-${desde}-a-${hasta}.csv`, [
      [
        'Fecha retiro',
        'Hora carga',
        'Repartidor',
        'Dirección',
        'Localidad',
        'Partido',
        'Tipo',
        'Distancia',
        'Estado',
        'Fecha entrega',
        'Intentos',
        'Código',
        'Nota',
      ],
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
    <VisorFotos>
      <div className="encabezado">
        <div>
          <div className="sub" style={{ marginTop: 0 }}>
            {fechaLarga(hoy())}
          </div>
          <h1>Panel del equipo</h1>
        </div>
        <button className="boton" onClick={exportar} disabled={filtradas.length === 0}>
          Exportar a Excel
        </button>
      </div>

      <div className="tarjeta filtros">
        <Periodos
          periodo={periodo}
          fecha={fecha}
          onPeriodo={(p) => {
            setPeriodo(p);
            setPagina(1);
          }}
          onFecha={(f) => {
            setFecha(f);
            setPagina(1);
          }}
        />
        <select className="campo" aria-label="Repartidor" value={repartidor} onChange={(e) => setRepartidor(e.target.value)}>
          <option value="">Todos los repartidores</option>
          {(equipo.datos ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {nombreDe(p)}
            </option>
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
        </select>
        <select className="campo" aria-label="Zona" value={zonaFiltro} onChange={(e) => setZonaFiltro(e.target.value as '' | Distancia)}>
          <option value="">Todas las zonas</option>
          {ZONAS.map((z) => (
            <option key={z} value={z}>
              Solo {ETIQUETA_ZONA[z]}
            </option>
          ))}
        </select>
        <select className="campo" aria-label="Estado" value={estado} onChange={(e) => setEstado(e.target.value as '' | Estado | 'no')}>
          <option value="">Todos los estados</option>
          <option value="entregado">Entregados</option>
          <option value="no">No entregados</option>
          <option value="ausente">Ausentes</option>
          <option value="rechazado">Rechazados</option>
          <option value="devuelto">Devueltos</option>
        </select>
        <input
          className="campo"
          style={{ flex: '1 1 180px' }}
          placeholder="Buscar dirección o código…"
          aria-label="Buscar"
          value={buscar}
          onChange={(e) => setBuscar(e.target.value)}
        />
      </div>

      <Estado_ cargando={cargando && !datos} error={error} />

      <div className="kpis">
        <Kpi t="Paquetes" v={r.total} />
        <Kpi t="Flex" v={r.flex + r.turbo} />
        <Kpi t="Particulares" v={r.particular} />
        <Kpi t="Turbo" v={r.turbo} />
        <Kpi t="CABA · Corto · Largo · XL" v={ZONAS.map((z) => r.zonas[z]).join(' · ')} />
        <Kpi t="No entregados" v={r.noEntregados} tipo="ambar" />
      </div>

      <section className="tarjeta tabla">
        <h2>Por repartidor</h2>
        <table style={{ minWidth: 640 }}>
          <thead>
            <tr>
              <th>Repartidor</th>
              <th>Flex</th>
              <th>Turbo</th>
              <th>Particulares</th>
              {ZONAS.map((z) => (
                <th key={z}>{ETIQUETA_ZONA[z]}</th>
              ))}
              <th>Entregados</th>
              <th>No entregados</th>
            </tr>
          </thead>
          <tbody>
            {porRepartidor.map((p) => (
              <tr key={p.id}>
                <td style={{ fontWeight: 600 }}>{p.nombre}</td>
                <td>{p.r.flex}</td>
                <td>{p.r.turbo}</td>
                <td>{p.r.particular}</td>
                {ZONAS.map((z) => (
                  <td key={z}>{p.r.zonas[z]}</td>
                ))}
                <td>{p.r.entregados}</td>
                <td>{p.r.noEntregados}</td>
              </tr>
            ))}
            {porRepartidor.length === 0 && (
              <tr>
                <td colSpan={10} className="vacio">
                  Sin cargas en este período
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      <section className="tarjeta tabla">
        <h2>Entregas ({filtradas.length})</h2>
        <div className="filtros" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', padding: '0 12px 10px' }}>
          <button
            className="boton borde chico"
            onClick={() => setMarcadas(todasMarcadas ? new Set() : new Set(visibles.map((c) => c.id)))}
            disabled={visibles.length === 0}
          >
            {todasMarcadas ? 'Desmarcar todos' : `Marcar los ${visibles.length} que se ven`}
          </button>
          <b style={{ fontSize: 14 }}>{marcadasLista.length} marcados</b>
          <button
            className="boton borde chico"
            disabled={!paraTicket.length}
            title="Imprime el ticket de un repartidor: los marcados, o si no marcaste nada, todo lo filtrado"
            onClick={imprimirTicket}
          >
            🖨 Ticket
          </button>
          {marcadasLista.length > 0 && (
            <>
              <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                <input
                  className="campo"
                  type="date"
                  aria-label="Pasar al día"
                  value={nuevoDia}
                  max={hoy()}
                  onChange={(e) => setNuevoDia(e.target.value)}
                />
                <button
                  className="boton borde chico"
                  disabled={!nuevoDia || ocupado}
                  onClick={() => enMasa({ fecha_retiro: nuevoDia }, `pasar al ${fechaCorta(nuevoDia)}`)}
                >
                  Cambiar el día
                </button>
              </span>
              <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                <select className="campo" aria-label="Pasar a otro repartidor" value={aQuien} onChange={(e) => setAQuien(e.target.value)}>
                  <option value="">Pasar a…</option>
                  {(equipo.datos ?? [])
                    .filter((p) => p.activo)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {nombreDe(p)}
                      </option>
                    ))}
                </select>
                <button
                  className="boton borde chico"
                  disabled={!aQuien || ocupado}
                  onClick={() => enMasa({ repartidor_id: aQuien, por_asignar: false }, `pasar a ${nombreDe(porId.get(aQuien))}`)}
                >
                  Pasar
                </button>
              </span>
              <button
                className="boton chico"
                style={{ background: 'var(--rojo, #b3261e)', color: '#fff' }}
                disabled={ocupado}
                onClick={eliminarMarcadas}
              >
                🗑 Eliminar {marcadasLista.length}
              </button>
            </>
          )}
        </div>
        <table style={{ minWidth: 860 }}>
          <thead>
            <tr>
              <th style={{ width: 32 }}></th>
              <th>{periodo === 'dia' ? 'Hora' : 'Fecha'}</th>
              <th>Repartidor</th>
              <th style={{ width: 56 }}>Foto</th>
              <th>Dirección</th>
              <th>Partido</th>
              <th>Tipo</th>
              <th>Distancia</th>
              <th>Estado</th>
              <th>Cambiar</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((c) => (
              <tr key={c.id} style={marcadas.has(c.id) ? { background: 'var(--azul-suave, #eef4ff)' } : undefined}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Marcar ${c.direccion || c.codigo}`}
                    checked={marcadas.has(c.id)}
                    onChange={() =>
                      setMarcadas((m) => {
                        const n = new Set(m);
                        if (n.has(c.id)) n.delete(c.id);
                        else n.add(c.id);
                        return n;
                      })
                    }
                  />
                </td>
                <td style={{ color: 'var(--gris)', whiteSpace: 'nowrap' }}>{periodo === 'dia' ? hora(c.creado_en) : fechaCorta(c.fecha_retiro)}</td>
                <td style={{ fontWeight: 600 }}>
                  {nombreDe(porId.get(c.repartidor_id))}
                  {miId && c.foto_path?.startsWith(`${miId}/`) && c.repartidor_id !== miId && (
                    <div style={{ fontSize: 11, fontWeight: 400, color: 'var(--azul)' }}>la subiste vos</div>
                  )}
                </td>
                <td>
                  <Miniatura
                    src={c.foto_path ? enlaces.get(c.foto_path) : null}
                    titulo={`${c.direccion || c.codigo || 'Etiqueta'} · ${nombreDe(porId.get(c.repartidor_id))}`}
                  />
                </td>
                <td>
                  {c.direccion}
                  {c.localidad ? `, ${c.localidad}` : ''}
                  {c.nota && <div style={{ fontSize: 12, color: 'var(--gris)' }}>{c.nota}</div>}
                </td>
                <td>{c.partido}</td>
                <td>
                  <select
                    className="campo"
                    style={{ minHeight: 32 }}
                    aria-label="Tipo de envío"
                    value={c.tipo}
                    onChange={(e) => cambiarTipo(c, e.target.value as Tipo)}
                  >
                    {(['flex', 'turbo', 'particular', ...(c.tipo === 'xl' ? ['xl'] : [])] as Tipo[]).map((t) => (
                      <option key={t} value={t}>
                        {ETIQUETA_TIPO[t]}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <PDistancia d={c.distancia} />
                </td>
                <td>
                  <PEstado e={c.estado} />
                </td>
                <td>
                  <select
                    className="campo"
                    style={{ minHeight: 32 }}
                    aria-label="Cambiar estado"
                    value={c.estado}
                    onChange={(e) => cambiarEstado(c, e.target.value as Estado)}
                  >
                    {(['entregado', 'ausente', 'rechazado', 'pendiente', 'devuelto'] as Estado[]).map((e) => (
                      <option key={e} value={e}>
                        {ETIQUETA_ESTADO[e]}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <button className="boton borde chico" onClick={() => setEditando(c)}>
                    Editar
                  </button>
                </td>
              </tr>
            ))}
            {filtradas.length === 0 && !cargando && (
              <tr>
                <td colSpan={11} className="vacio">
                  No hay entregas con estos filtros
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {visibles.length < filtradas.length && (
          <div style={{ padding: 12, textAlign: 'center' }}>
            <button className="boton" onClick={() => setPagina((p) => p + 1)}>
              Ver más
            </button>
          </div>
        )}
      </section>
      {editando && (
        <EditarCarga
          carga={editando}
          foto={editando.foto_path ? enlaces.get(editando.foto_path) : null}
          repartidores={(equipo.datos ?? []).filter((p) => p.activo)}
          onCerrar={() => setEditando(null)}
          onGuardado={() => {
            setEditando(null);
            recargar();
          }}
        />
      )}
    </VisorFotos>
  );
}
