import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import readXlsxFile from 'read-excel-file/browser';
import { localidades, nombreDe, perfiles, useDatos } from '../lib/api';
import { mensajeError, supabase } from '../lib/supabase';
import {
  choferesDelListado,
  esListadoLogistica,
  fechaCorta,
  fechasDelListado,
  filaACarga,
  parsearListadoLogistica,
  type Carga,
  type FilaLogistica,
} from '../shared';
import { Estado_, PDistancia } from '../ui/comun';

interface Fila {
  clave: string; // código del envío (o dirección si no tiene)
  fila: FilaLogistica;
  existente: Carga | null; // si ya estaba cargado en Cuadra
}

async function excelATexto(f: File): Promise<string> {
  const hojas = await readXlsxFile(f);
  return hojas
    .flatMap((h) => h.data)
    .map((fila) => fila.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(';'))
    .join('\n');
}

/** Trae las cargas que ya existen con esos códigos (de a 200 para no pasarse del largo de la consulta). */
async function cargasPorCodigo(codigos: string[]): Promise<Carga[]> {
  const res: Carga[] = [];
  for (let i = 0; i < codigos.length; i += 200) {
    const { data, error } = await supabase.from('cargas').select('*').in('codigo', codigos.slice(i, i + 200));
    if (error) throw error;
    res.push(...(data as Carga[]));
  }
  return res;
}

export function Asignar() {
  const equipo = useDatos(perfiles, []);
  const zonas = useDatos(localidades, []);
  const repartidores = (equipo.datos ?? []).filter((p) => p.activo);
  const porId = new Map((equipo.datos ?? []).map((p) => [p.id, p]));

  const [nombreArchivo, setNombreArchivo] = useState('');
  const [listado, setListado] = useState<FilaLogistica[]>([]);
  const [chofer, setChofer] = useState('');
  const [fecha, setFecha] = useState('');
  const [existentes, setExistentes] = useState<Map<string, Carga>>(new Map());
  const [asignacion, setAsignacion] = useState<Record<string, string>>({}); // clave → repartidor_id
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [destinoMasivo, setDestinoMasivo] = useState('');
  const [verCancelados, setVerCancelados] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');

  const filas: Fila[] = useMemo(
    () =>
      listado
        .filter((f) => (!chofer || f.chofer === chofer) && (!fecha || f.fecha === fecha) && (verCancelados || f.estadoNormal !== 'cancelado'))
        .map((f) => {
          const clave = f.idExterno || f.idInterno || `${f.direccion}|${f.localidad}`;
          return { clave, fila: f, existente: existentes.get(f.idExterno) ?? existentes.get(f.idInterno) ?? null };
        }),
    [listado, chofer, fecha, verCancelados, existentes],
  );

  // Al cargar el archivo, busca cuáles ya están en Cuadra y a quién están asignados.
  useEffect(() => {
    const codigos = [...new Set(listado.flatMap((f) => [f.idExterno, f.idInterno]).filter(Boolean))];
    if (codigos.length === 0) return;
    let vigente = true;
    cargasPorCodigo(codigos)
      .then((cs) => {
        if (!vigente) return;
        setExistentes(new Map(cs.filter((c) => c.codigo).map((c) => [c.codigo as string, c])));
      })
      .catch((e) => vigente && setError(mensajeError(e)));
    return () => {
      vigente = false;
    };
  }, [listado]);

  function leer(texto: string, nombre: string) {
    setError('');
    setMensaje('');
    if (!esListadoLogistica(texto)) {
      setError('Ese archivo no tiene el formato del listado de la logística (columnas internalID, externalID, chofer, address, status).');
      return;
    }
    const l = parsearListadoLogistica(texto);
    setListado(l);
    setNombreArchivo(`${nombre} · ${l.length} envíos`);
    setAsignacion({});
    setMarcadas(new Set());
    // Por defecto: el chofer con más envíos (normalmente tu cuenta) y la fecha más nueva.
    const conteo = new Map<string, number>();
    for (const f of l) if (f.chofer) conteo.set(f.chofer, (conteo.get(f.chofer) ?? 0) + 1);
    setChofer([...conteo.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '');
    setFecha(fechasDelListado(l)[0] ?? '');
  }

  async function subir(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      leer(/\.xlsx$/i.test(f.name) ? await excelATexto(f) : await f.text(), f.name);
    } catch (err) {
      setError(`No pude leer el archivo: ${mensajeError(err)}`);
    } finally {
      e.target.value = '';
    }
  }

  // Envíos que un repartidor cargó solo con el QR (sin dirección): el listado tiene la dirección.
  const sinDireccion = useMemo(
    () =>
      listado
        .map((f) => ({ f, c: existentes.get(f.idExterno) ?? existentes.get(f.idInterno) }))
        .filter((x): x is { f: FilaLogistica; c: Carga } => Boolean(x.c && !x.c.direccion?.trim())),
    [listado, existentes],
  );

  async function completarDirecciones() {
    setGuardando(true);
    setError('');
    try {
      for (const { f, c } of sinDireccion) {
        const d = filaACarga(f, zonas.datos ?? []);
        const cambios: Partial<Carga> = { direccion: d.direccion, localidad: d.localidad, partido: d.partido };
        if (!c.distancia_cambiada) cambios.distancia = d.distancia; // si el repartidor la cambió a mano, se respeta
        const { error: e } = await supabase.from('cargas').update(cambios).eq('id', c.id);
        if (e) throw e;
      }
      setMensaje(`Listo: se completaron ${sinDireccion.length} direcciones con el listado.`);
      const codigos = [...new Set(listado.flatMap((f) => [f.idExterno, f.idInterno]).filter(Boolean))];
      const cs = await cargasPorCodigo(codigos);
      setExistentes(new Map(cs.filter((c) => c.codigo).map((c) => [c.codigo as string, c])));
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setGuardando(false);
    }
  }

  const destino = (x: Fila) => asignacion[x.clave] ?? x.existente?.repartidor_id ?? '';
  const cambios = filas.filter((x) => destino(x) && destino(x) !== x.existente?.repartidor_id);

  function aplicarMasivo() {
    if (!destinoMasivo) return;
    setAsignacion((a) => {
      const n = { ...a };
      for (const x of filas) if (marcadas.has(x.clave)) n[x.clave] = destinoMasivo;
      return n;
    });
    setMarcadas(new Set());
  }

  async function guardar() {
    setGuardando(true);
    setError('');
    setMensaje('');
    try {
      const nuevas = cambios.filter((x) => !x.existente);
      const reasignar = cambios.filter((x) => x.existente);
      for (const x of reasignar) {
        const { error: e } = await supabase.from('cargas').update({ repartidor_id: destino(x) }).eq('id', x.existente!.id);
        if (e) throw e;
      }
      const filasNuevas = nuevas.map((x) => ({
        client_id: crypto.randomUUID(),
        repartidor_id: destino(x),
        ...filaACarga(x.fila, zonas.datos ?? []),
      }));
      for (let i = 0; i < filasNuevas.length; i += 200) {
        const { error: e } = await supabase.from('cargas').insert(filasNuevas.slice(i, i + 200));
        if (e) throw e;
      }
      setMensaje(`Listo: ${nuevas.length} envíos nuevos asignados y ${reasignar.length} reasignados. Los repartidores los ven en la app, en Pendientes.`);
      setAsignacion({});
      const codigos = [...new Set(listado.flatMap((f) => [f.idExterno, f.idInterno]).filter(Boolean))];
      const cs = await cargasPorCodigo(codigos);
      setExistentes(new Map(cs.filter((c) => c.codigo).map((c) => [c.codigo as string, c])));
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setGuardando(false);
    }
  }

  const todasMarcadas = filas.length > 0 && filas.every((x) => marcadas.has(x.clave));
  const zonaDe = (x: Fila) => filaACarga(x.fila, zonas.datos ?? []);

  return (
    <>
      <div>
        <h1>Asignar envíos</h1>
        <p className="sub">
          Subí el listado que exportás de la logística, elegí tus envíos y asignalos a cada repartidor. A cada uno le aparecen en la app, en
          Pendientes, y cuando escanea la etiqueta se marca como entregado.
        </p>
      </div>
      <Estado_ cargando={equipo.cargando || zonas.cargando} error={error || equipo.error || zonas.error} />

      <div className="tarjeta" style={{ border: '2px dashed #b9c0cb', padding: 18, display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ flex: '1 1 300px' }}>
          <div style={{ fontWeight: 600 }}>{nombreArchivo || 'Subí el listado de la logística (CSV o Excel)'}</div>
          <div style={{ fontSize: 13, color: 'var(--gris)' }}>El mismo archivo que exportás de Cardinal.</div>
        </div>
        <label className="boton primario" style={{ display: 'inline-flex', alignItems: 'center' }}>
          Elegir archivo
          <input type="file" accept=".csv,.xlsx,.txt" onChange={subir} style={{ display: 'none' }} />
        </label>
      </div>

      {listado.length > 0 && (
        <>
          <div className="tarjeta filtros">
            <label className="etiqueta" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              Chofer en la logística
              <select className="campo" value={chofer} onChange={(e) => setChofer(e.target.value)}>
                <option value="">Todos</option>
                {choferesDelListado(listado).map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label className="etiqueta" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              Fecha
              <select className="campo" value={fecha} onChange={(e) => setFecha(e.target.value)}>
                <option value="">Todas</option>
                {fechasDelListado(listado).map((f) => <option key={f} value={f}>{fechaCorta(f)}</option>)}
              </select>
            </label>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}>
              <input type="checkbox" checked={verCancelados} onChange={(e) => setVerCancelados(e.target.checked)} />
              Mostrar cancelados
            </label>
          </div>

          <div className="tarjeta filtros">
            <span style={{ fontWeight: 600 }}>{marcadas.size} marcados</span>
            <select className="campo" aria-label="Repartidor para los marcados" value={destinoMasivo} onChange={(e) => setDestinoMasivo(e.target.value)}>
              <option value="">Asignar a…</option>
              {repartidores.map((p) => <option key={p.id} value={p.id}>{nombreDe(p)}</option>)}
            </select>
            <button className="boton borde" disabled={!destinoMasivo || marcadas.size === 0} onClick={aplicarMasivo}>Asignar marcados</button>
            <span style={{ flex: 1 }} />
            <button className="boton primario" disabled={guardando || cambios.length === 0} onClick={guardar}>
              {guardando ? 'Guardando…' : `Guardar asignación (${cambios.length})`}
            </button>
          </div>
          {mensaje && <div style={{ color: 'var(--verde)', fontSize: 14 }}>{mensaje}</div>}

          {sinDireccion.length > 0 && (
            <div className="tarjeta filtros" style={{ borderLeft: '4px solid var(--ambar)' }}>
              <span style={{ flex: '1 1 300px', fontSize: 14 }}>
                <b>{sinDireccion.length}</b> {sinDireccion.length === 1 ? 'envío fue cargado' : 'envíos fueron cargados'} solo con el QR, sin dirección.
                Este listado tiene la dirección y la zona: ¿las completo?
              </span>
              <button className="boton primario" disabled={guardando} onClick={completarDirecciones}>
                Completar {sinDireccion.length} {sinDireccion.length === 1 ? 'dirección' : 'direcciones'}
              </button>
            </div>
          )}

          <section className="tarjeta tabla">
            <h2>Envíos ({filas.length})</h2>
            <table style={{ minWidth: 900 }}>
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      aria-label="Marcar todos"
                      checked={todasMarcadas}
                      onChange={() => setMarcadas(todasMarcadas ? new Set() : new Set(filas.map((x) => x.clave)))}
                    />
                  </th>
                  <th>Fecha</th><th>Dirección</th><th>Localidad</th><th>Distancia</th><th>Estado logística</th><th>Repartidor</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((x) => {
                  const z = zonaDe(x);
                  const cambio = destino(x) && destino(x) !== x.existente?.repartidor_id;
                  return (
                    <tr key={x.clave} style={cambio ? { background: '#f6f8ff' } : undefined}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Marcar ${x.fila.direccion}`}
                          checked={marcadas.has(x.clave)}
                          onChange={() =>
                            setMarcadas((m) => {
                              const n = new Set(m);
                              if (n.has(x.clave)) n.delete(x.clave);
                              else n.add(x.clave);
                              return n;
                            })
                          }
                        />
                      </td>
                      <td style={{ color: 'var(--gris)', whiteSpace: 'nowrap' }}>{fechaCorta(x.fila.fecha)}</td>
                      <td>
                        {x.fila.direccion}
                        <div style={{ fontSize: 12, color: 'var(--gris)' }}>{x.fila.cliente} · {x.fila.idExterno || x.fila.idInterno}</div>
                      </td>
                      <td>{z.localidad}{z.partido ? <div style={{ fontSize: 12, color: 'var(--gris)' }}>{z.partido}</div> : null}</td>
                      <td>{z.partido ? <PDistancia d={z.distancia} /> : <span style={{ fontSize: 12, color: 'var(--ambar)' }}>fuera de zona</span>}</td>
                      <td>{x.fila.estado}</td>
                      <td>
                        <select
                          className="campo"
                          style={{ minHeight: 34 }}
                          aria-label="Repartidor"
                          value={destino(x)}
                          onChange={(e) => setAsignacion((a) => ({ ...a, [x.clave]: e.target.value }))}
                        >
                          <option value="">Sin asignar</option>
                          {repartidores.map((p) => <option key={p.id} value={p.id}>{nombreDe(p)}</option>)}
                        </select>
                        {x.existente && !cambio && (
                          <div style={{ fontSize: 12, color: 'var(--verde)' }}>ya asignado a {nombreDe(porId.get(x.existente.repartidor_id))}</div>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {filas.length === 0 && (
                  <tr><td colSpan={7} className="vacio">No hay envíos con estos filtros</td></tr>
                )}
              </tbody>
            </table>
          </section>
        </>
      )}
    </>
  );
}
