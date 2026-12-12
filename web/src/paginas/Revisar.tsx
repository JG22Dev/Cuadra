import { useMemo, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import readXlsxFile from 'read-excel-file/browser';
import { cargasEntre, localidades, nombreDe, perfiles, useDatos } from '../lib/api';
import { mensajeError, supabase } from '../lib/supabase';
import {
  cambiosParaCorregir,
  choferesDelListado,
  compararCarga,
  cruzarListado,
  esListadoLogistica,
  estaBien,
  fechaCorta,
  fechasDelListado,
  filaACarga,
  parsearListadoLogistica,
  type Carga,
  type Diferencia,
  type FilaLogistica,
  type Referencia,
} from '../shared';
import { Estado_, Kpi } from '../ui/comun';

interface Item {
  carga: Carga;
  fila: FilaLogistica;
  ref: Referencia;
  diferencias: Diferencia[];
  bien: boolean;
}

async function excelATexto(f: File): Promise<string> {
  const hojas = await readXlsxFile(f);
  return hojas
    .flatMap((h) => h.data)
    .map((fila) => fila.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(';'))
    .join('\n');
}

/** Las cargas que pueden corresponder al listado: por código, y las de esas fechas (para cruzar por dirección). */
async function cargasDelListado(l: FilaLogistica[]): Promise<Carga[]> {
  const codigos = [...new Set(l.flatMap((f) => [f.idExterno, f.idInterno]).filter(Boolean))];
  const fechas = fechasDelListado(l);
  const res: Carga[] = [];
  for (let i = 0; i < codigos.length; i += 200) {
    const { data, error } = await supabase.from('cargas').select('*').in('codigo', codigos.slice(i, i + 200));
    if (error) throw error;
    res.push(...(data as Carga[]));
  }
  if (fechas.length) res.push(...(await cargasEntre(fechas[fechas.length - 1], fechas[0])));
  return [...new Map(res.map((c) => [c.id, c])).values()];
}

export function Revisar() {
  const equipo = useDatos(perfiles, []);
  const zonas = useDatos(localidades, []);
  const porId = new Map((equipo.datos ?? []).map((p) => [p.id, p]));

  const [nombreArchivo, setNombreArchivo] = useState('');
  const [listado, setListado] = useState<FilaLogistica[]>([]);
  const [cargas, setCargas] = useState<Carga[]>([]);
  const [chofer, setChofer] = useState('');
  const [deQuien, setDeQuien] = useState('');
  const [verRevisados, setVerRevisados] = useState(false);
  const [saliendo, setSaliendo] = useState<Set<string>>(new Set());
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');

  const items: Item[] = useMemo(() => {
    const filas = listado.filter((f) => !chofer || f.chofer === chofer);
    const { coinciden, estadoDistinto, noEntregados, canceladosConCarga } = cruzarListado(filas, cargas);
    return [...coinciden, ...estadoDistinto, ...noEntregados, ...canceladosConCarga]
      .filter((x): x is typeof x & { carga: Carga } => Boolean(x.carga))
      .map(({ carga, fila }) => {
        const d = filaACarga(fila, zonas.datos ?? []);
        // Si la localidad no está en tus zonas, no se puede saber si es corto o largo: no se compara.
        const ref: Referencia = {
          direccion: d.direccion,
          localidad: d.localidad,
          partido: d.partido,
          distancia: d.partido ? d.distancia : undefined,
          tipo: d.tipo,
          estado: d.estado,
        };
        const diferencias = compararCarga(carga, ref);
        return { carga, fila, ref, diferencias, bien: estaBien(diferencias) };
      });
  }, [listado, chofer, cargas, zonas.datos]);

  const visibles = items.filter((x) => (!deQuien || x.carga.repartidor_id === deQuien) && (verRevisados || !x.carga.revisado_en));
  const aCorregir = visibles.filter((x) => !x.bien);
  const bien = visibles.filter((x) => x.bien);
  const revisados = items.filter((x) => x.carga.revisado_en && (!deQuien || x.carga.repartidor_id === deQuien)).length;
  const repartidoresConCargas = [...new Set(items.map((x) => x.carga.repartidor_id))];

  async function leer(texto: string, nombre: string) {
    setError('');
    setMensaje('');
    if (!esListadoLogistica(texto)) {
      setError('Ese archivo no tiene el formato del listado de la logística (columnas internalID, externalID, chofer, address, status).');
      return;
    }
    const l = parsearListadoLogistica(texto);
    setOcupado(true);
    try {
      setCargas(await cargasDelListado(l));
      setListado(l);
      setNombreArchivo(`${nombre} · ${l.length} envíos`);
      setChofer('');
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setOcupado(false);
    }
  }

  async function subir(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      await leer(/\.xlsx$/i.test(f.name) ? await excelATexto(f) : await f.text(), f.name);
    } catch (err) {
      setError(`No pude leer el archivo: ${mensajeError(err)}`);
    } finally {
      e.target.value = '';
    }
  }

  /** Guarda en la base: corrige (si hace falta) y marca como revisado. Las filas se van con una animación. */
  async function resolver(xs: Item[], corregir: boolean) {
    if (xs.length === 0) return;
    setOcupado(true);
    setError('');
    try {
      const { data: u } = await supabase.auth.getUser();
      const marca = { revisado_en: new Date().toISOString(), revisado_por: u.user?.id ?? null };
      const actualizadas = new Map<string, Partial<Carga>>();
      const simples = xs.filter((x) => !corregir || x.bien).map((x) => x.carga.id);
      for (let i = 0; i < simples.length; i += 200) {
        const { error: e } = await supabase.from('cargas').update(marca).in('id', simples.slice(i, i + 200));
        if (e) throw e;
      }
      for (const id of simples) actualizadas.set(id, marca);
      for (const x of xs.filter((y) => corregir && !y.bien)) {
        const cambios = { ...cambiosParaCorregir(x.diferencias, x.ref), ...marca };
        const { error: e } = await supabase.from('cargas').update(cambios).eq('id', x.carga.id);
        if (e) throw e;
        actualizadas.set(x.carga.id, cambios);
      }
      if (!verRevisados) {
        setSaliendo(new Set(xs.map((x) => x.carga.id)));
        await new Promise((r) => setTimeout(r, 350));
      }
      setCargas((cs) => cs.map((c) => (actualizadas.has(c.id) ? { ...c, ...actualizadas.get(c.id) } : c)));
      setSaliendo(new Set());
      const n = xs.length;
      setMensaje(`✓ ${n} ${n === 1 ? 'envío' : 'envíos'} ${corregir ? 'corregido' : 'aprobado'}${n === 1 ? '' : 's'}.`);
    } catch (e) {
      const m = mensajeError(e);
      setError(/revisado/.test(m) ? 'Falta correr la migración 006_revision.sql en Supabase (SQL Editor).' : m);
      setSaliendo(new Set());
    } finally {
      setOcupado(false);
    }
  }

  const quien = (c: Carga) => nombreDe(porId.get(c.repartidor_id));

  return (
    <>
      <div>
        <h1>Revisar cargas</h1>
        <p className="sub">
          Subí el listado de Cardinal y comparo, envío por envío, lo que cargó cada repartidor: corto/largo, zona, dirección y tipo. Te muestro qué
          está bien y qué hay que corregir. No se cambia nada hasta que vos lo apruebes.
        </p>
      </div>
      <Estado_ cargando={equipo.cargando || zonas.cargando} error={error || equipo.error || zonas.error} />

      <div className="tarjeta" style={{ border: '2px dashed #b9c0cb', padding: 18, display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ flex: '1 1 300px' }}>
          <div style={{ fontWeight: 600 }}>{nombreArchivo || 'Subí el listado de la logística (CSV o Excel)'}</div>
          <div style={{ fontSize: 13, color: 'var(--gris)' }}>El mismo archivo que exportás de Cardinal.</div>
        </div>
        <label className="boton primario" style={{ display: 'inline-flex', alignItems: 'center' }}>
          {ocupado && !listado.length ? 'Leyendo…' : nombreArchivo ? 'Cambiar archivo' : 'Elegir archivo'}
          <input type="file" accept=".csv,.xlsx,.txt" onChange={subir} style={{ display: 'none' }} />
        </label>
      </div>

      {listado.length > 0 && (
        <>
          <div className="tarjeta filtros">
            <label className="etiqueta" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              Repartidor
              <select className="campo" value={deQuien} onChange={(e) => setDeQuien(e.target.value)}>
                <option value="">Todos</option>
                {repartidoresConCargas.map((id) => <option key={id} value={id}>{nombreDe(porId.get(id))}</option>)}
              </select>
            </label>
            <label className="etiqueta" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              Chofer en la logística
              <select className="campo" value={chofer} onChange={(e) => setChofer(e.target.value)}>
                <option value="">Todos</option>
                {choferesDelListado(listado).map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}>
              <input type="checkbox" checked={verRevisados} onChange={(e) => setVerRevisados(e.target.checked)} />
              Ver también los ya revisados
            </label>
          </div>

          <div className="kpis">
            <Kpi t="Para corregir" v={aCorregir.length} tipo="rojo" nota="Algo no coincide" />
            <Kpi t="Están bien" v={bien.length} tipo="verde" nota="Coinciden con el listado" />
            <Kpi t="Ya revisados" v={revisados} nota="Los aprobaste antes" />
          </div>

          {mensaje && <div style={{ color: 'var(--verde)', fontSize: 14, fontWeight: 600 }}>{mensaje}</div>}

          {/* Para corregir */}
          <section className="tarjeta relleno" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <h2 style={{ margin: 0, flex: 1 }}>Para corregir ({aCorregir.length})</h2>
              {aCorregir.length > 1 && (
                <button className="boton borde" disabled={ocupado} onClick={() => resolver(aCorregir, true)}>
                  Corregir los {aCorregir.length} como dice el listado
                </button>
              )}
            </div>
            {aCorregir.length === 0 && <div className="vacio">🎉 No hay nada para corregir</div>}
            {aCorregir.map((x) => (
              <div
                key={x.carga.id}
                className={saliendo.has(x.carga.id) ? 'revision fila-saliendo' : 'revision'}
                style={{ border: '1px solid var(--borde, #e3e7ee)', borderRadius: 12, padding: 12, display: 'flex', gap: 12, flexWrap: 'wrap' }}
              >
                <div style={{ flex: '1 1 260px' }}>
                  <div style={{ fontWeight: 600 }}>{x.carga.direccion || x.fila.direccion}</div>
                  <div style={{ fontSize: 12, color: 'var(--gris)' }}>
                    {quien(x.carga)} · {fechaCorta(x.carga.fecha_retiro)} · {x.carga.codigo ?? 'sin código'}
                    {x.carga.revisado_en ? ' · ya revisado' : ''}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 8 }}>
                    {x.diferencias.map((d) => (
                      <div key={d.campo} style={{ fontSize: 14, opacity: d.importante ? 1 : 0.65 }}>
                        <b>{d.etiqueta}:</b>{' '}
                        <span style={{ color: 'var(--rojo, #b3261e)', textDecoration: d.importante ? 'line-through' : undefined }}>{d.cargado}</span>
                        {' → '}
                        <span style={{ color: 'var(--verde)', fontWeight: 600 }}>{d.correcto}</span>
                        {!d.importante && <span style={{ fontSize: 12, color: 'var(--gris)' }}> (solo aviso)</span>}
                        {d.campo === 'distancia' && x.carga.distancia_cambiada && (
                          <span style={{ fontSize: 12, color: 'var(--gris)' }}> (el repartidor la cambió a mano)</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, justifyContent: 'center' }}>
                  <button className="boton primario chico" disabled={ocupado} onClick={() => resolver([x], true)}>
                    Corregir
                  </button>
                  <button className="boton borde chico" disabled={ocupado} onClick={() => resolver([x], false)}>
                    Está bien así
                  </button>
                </div>
              </div>
            ))}
          </section>

          {/* Están bien */}
          <section className="tarjeta relleno" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <h2 style={{ margin: 0, flex: 1 }}>Están bien ({bien.length})</h2>
              {bien.length > 0 && (
                <button className="boton primario" disabled={ocupado} onClick={() => resolver(bien, false)}>
                  ✓ Aprobar los {bien.length}
                </button>
              )}
            </div>
            {bien.length > 0 && (
              <details>
                <summary style={{ cursor: 'pointer', fontSize: 14 }}>Ver cuáles son</summary>
                <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 14 }}>
                  {bien.map((x) => (
                    <li key={x.carga.id} className={saliendo.has(x.carga.id) ? 'fila-saliendo' : undefined}>
                      {x.carga.direccion}
                      {x.carga.localidad ? `, ${x.carga.localidad}` : ''} · {quien(x.carga)}
                      {x.diferencias.length > 0 && (
                        <span style={{ color: 'var(--gris)' }}> · estado: {x.diferencias[0].cargado} en Cuadra, {x.diferencias[0].correcto} en la logística</span>
                      )}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>

          <p style={{ fontSize: 13, color: 'var(--gris)' }}>
            Los envíos que están en el listado pero nadie cargó (o al revés) los ves en <Link to="/cierre">Cierre del día</Link>.
          </p>
        </>
      )}
    </>
  );
}
