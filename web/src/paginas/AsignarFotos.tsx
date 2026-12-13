// Asignar envíos → Desde fotos.
// El admin carga todas las etiquetas con el celular ("¿Para quién son?" → Sin asignar)
// y acá las reparte. Si un repartidor ya había cargado ese mismo envío, se coteja en vez de duplicarlo.
import { useEffect, useMemo, useState } from 'react';
import { cargasSinAsignar, nombreDe } from '../lib/api';
import { mensajeError, supabase } from '../lib/supabase';
import { abrirTicket, contarZonas, guardarTicket } from '../lib/ticket';
import {
  cambiosParaCorregir,
  claveDireccion,
  compararCarga,
  fechaCorta,
  hoy,
  type Carga,
  type Diferencia,
  type Perfil,
  type Referencia,
} from '../shared';
import { SubirFotos } from './SubirFotos';
import { EditarCarga } from '../ui/EditarCarga';
import { Miniatura, VisorFotos, useEnlacesFotos } from '../ui/VistaFoto';

interface Item {
  c: Carga;
  /** el mismo envío, cargado por un repartidor */
  otro: Carga | null;
  /** cómo se dio cuenta de que es el mismo: código, misma foto o misma dirección */
  por?: 'codigo' | 'foto' | 'direccion';
  diferencias: Diferencia[];
}

const referenciaDe = (c: Carga): Referencia => ({
  direccion: c.direccion || undefined,
  localidad: c.partido ? c.localidad : undefined,
  partido: c.partido || undefined,
  distancia: c.partido || c.distancia_cambiada ? c.distancia : undefined,
  tipo: c.direccion ? c.tipo : undefined,
});

export function AsignarFotos({
  repartidores,
  porId,
  alCambiar,
}: {
  repartidores: Perfil[];
  porId: Map<string, Perfil>;
  alCambiar: (n: number) => void;
}) {
  const [cargas, setCargas] = useState<Carga[] | null>(null);
  const [otros, setOtros] = useState<Map<string, Carga>>(new Map());
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [destinoMasivo, setDestinoMasivo] = useState('');
  const [zona, setZona] = useState('');
  const [buscar, setBuscar] = useState('');
  const [saliendo, setSaliendo] = useState<Set<string>>(new Set());
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');
  const [dia, setDia] = useState(''); // filtro por día de carga
  const [nuevoDia, setNuevoDia] = useState('');
  const [editando, setEditando] = useState<Carga | null>(null);
  const [distintos, setDistintos] = useState<Set<string>>(new Set()); // coinciden en dirección pero no son el mismo

  async function cargar() {
    try {
      const cs = await cargasSinAsignar();
      const codigos = [...new Set(cs.map((c) => c.codigo).filter(Boolean))] as string[];
      const m = new Map<string, Carga>();
      for (let i = 0; i < codigos.length; i += 200) {
        const { data, error: e } = await supabase
          .from('cargas')
          .select('*')
          .in('codigo', codigos.slice(i, i + 200))
          .eq('por_asignar', false);
        if (e) throw e;
        for (const c of data as Carga[]) if (c.codigo) m.set(`cod:${c.codigo}`, c);
      }
      // La misma foto subida por un repartidor
      const huellas = [...new Set(cs.map((c) => c.foto_hash).filter(Boolean))] as string[];
      for (let i = 0; i < huellas.length; i += 200) {
        const { data } = await supabase
          .from('cargas')
          .select('*')
          .in('foto_hash', huellas.slice(i, i + 200))
          .eq('por_asignar', false);
        for (const c of (data ?? []) as Carga[]) if (c.foto_hash) m.set(`foto:${c.foto_hash}`, c);
      }
      // Sin código (la foto no tomó el QR): la misma dirección cargada cerca de esa fecha
      const fechas = cs.map((c) => c.fecha_retiro).sort();
      if (fechas.length) {
        const mover = (f: string, d: number) => new Date(new Date(`${f}T12:00:00`).getTime() + d * 86400000).toISOString().slice(0, 10);
        const { data } = await supabase
          .from('cargas')
          .select('*')
          .eq('por_asignar', false)
          .gte('fecha_retiro', mover(fechas[0], -3))
          .lte('fecha_retiro', mover(fechas[fechas.length - 1], 3))
          .range(0, 4999);
        for (const c of (data ?? []) as Carga[]) {
          const k = claveDireccion(c.direccion ?? '');
          if (k.length >= 6) m.set(`dir:${k}`, c);
        }
      }
      setOtros(m);
      setCargas(cs);
      alCambiar(cs.length);
    } catch (e) {
      const t = mensajeError(e);
      setError(/por_asignar/.test(t) ? 'Falta correr la migración 007 en Supabase (SQL Editor) para usar las fotos sin asignar.' : t);
      setCargas([]);
    }
  }
  useEffect(() => {
    cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const items: Item[] = useMemo(
    () =>
      (cargas ?? []).map((c) => {
        const k = claveDireccion(c.direccion ?? '');
        const candidatos: [Carga | undefined, Item['por']][] = [
          [c.codigo ? otros.get(`cod:${c.codigo}`) : undefined, 'codigo'],
          [c.foto_hash ? otros.get(`foto:${c.foto_hash}`) : undefined, 'foto'],
          [k.length >= 6 ? otros.get(`dir:${k}`) : undefined, 'direccion'],
        ];
        const [otro, por] = candidatos.find(([o, p]) => o && !(p === 'direccion' && distintos.has(c.id))) ?? [undefined, undefined];
        return {
          c,
          otro: otro ?? null,
          por,
          diferencias: otro ? compararCarga(otro, referenciaDe(c)).filter((d) => d.importante) : [],
        };
      }),
    [cargas, otros, distintos],
  );
  const enlaces = useEnlacesFotos(items.flatMap((x) => [x.c.foto_path, x.otro?.foto_path]));
  const zonaDe = (c: Carga) => c.partido || c.localidad || 'Sin zona';
  const dias = [...new Set(items.map((x) => x.c.fecha_retiro))].sort().reverse();
  const zonas = [...new Set(items.map((x) => zonaDe(x.c)))].sort();
  const visibles = items.filter((x) => {
    if (zona && zonaDe(x.c) !== zona) return false;
    if (dia && x.c.fecha_retiro !== dia) return false;
    if (buscar && !claveDireccion(`${x.c.direccion} ${x.c.localidad} ${x.c.codigo ?? ''}`).includes(claveDireccion(buscar))) return false;
    return true;
  });
  const libres = visibles.filter((x) => !x.otro);
  const yaCargados = visibles.filter((x) => x.otro);
  const coinciden = yaCargados.filter((x) => x.diferencias.length === 0 && x.por !== 'direccion');
  const marcadasVisibles = libres.filter((x) => marcadas.has(x.c.id));
  const resumen = contarZonas((marcadasVisibles.length ? marcadasVisibles : libres).map((x) => x.c));
  const todasMarcadas = libres.length > 0 && libres.every((x) => marcadas.has(x.c.id));

  async function conAnimacion(ids: string[], accion: () => Promise<void>, texto: string, despues?: () => Promise<void>) {
    setOcupado(true);
    setError('');
    try {
      await accion();
      setSaliendo(new Set(ids));
      await new Promise((r) => setTimeout(r, 350));
      setCargas((cs) => {
        const quedan = (cs ?? []).filter((c) => !ids.includes(c.id));
        alCambiar(quedan.length);
        return quedan;
      });
      setMarcadas(new Set());
      setMensaje(texto);
      if (despues) await despues();
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setSaliendo(new Set());
      setOcupado(false);
    }
  }

  async function cambiarZona(c: Carga, z: 'corto' | 'largo' | 'xl') {
    const cambios: Partial<Carga> =
      z === 'xl'
        ? { tipo: c.tipo === 'xl' ? 'flex' : 'xl' }
        : { distancia: z, distancia_cambiada: true, ...(c.tipo === 'xl' ? { tipo: 'flex' as const } : {}) };
    setCargas((cs) => (cs ?? []).map((x) => (x.id === c.id ? { ...x, ...cambios } : x)));
    const { error: e } = await supabase.from('cargas').update(cambios).eq('id', c.id);
    if (e) {
      setError(/check/.test(e.message) ? 'Para usar XL falta correr la migración 005 en Supabase.' : mensajeError(e));
      cargar();
    }
  }

  function asignar(xs: Item[], repartidorId: string, imprimir = false) {
    if (!repartidorId || xs.length === 0) return;
    // La pestaña del ticket se abre ya (al tocar), si no el navegador la bloquea.
    const ventana = imprimir ? window.open('', '_blank') : null;
    const ids = xs.map((x) => x.c.id);
    return conAnimacion(
      ids,
      async () => {
        for (let i = 0; i < ids.length; i += 200) {
          const { error: e } = await supabase
            .from('cargas')
            .update({ repartidor_id: repartidorId, por_asignar: false })
            .in('id', ids.slice(i, i + 200));
          if (e) throw e;
        }
      },
      `✓ ${ids.length} ${ids.length === 1 ? 'envío asignado' : 'envíos asignados'} a ${nombreDe(porId.get(repartidorId))}.`,
      imprimir
        ? async () => {
            const lista = xs.map((x) => ({ ...x.c, repartidor_id: repartidorId, por_asignar: false }));
            abrirTicket({ numero: await guardarTicket(repartidorId, lista), repartidor: nombreDe(porId.get(repartidorId)), cargas: lista }, ventana);
          }
        : undefined,
    );
  }

  /** Ya lo cargó un repartidor: se queda la de él (corregida o no) y se borra tu copia. */
  async function unir(xs: Item[], corregir: boolean) {
    const { data: u } = await supabase.auth.getUser();
    const marca = {
      revisado_en: new Date().toISOString(),
      revisado_por: u.user?.id ?? null,
    };
    return conAnimacion(
      xs.map((x) => x.c.id),
      async () => {
        for (const x of xs) {
          const otro = x.otro as Carga;
          const cambios = corregir ? cambiosParaCorregir(x.diferencias, referenciaDe(x.c)) : {};
          const { error: e1 } = await supabase
            .from('cargas')
            .update({ ...cambios, ...marca })
            .eq('id', otro.id);
          if (e1) throw e1;
          const { error: e2 } = await supabase.from('cargas').delete().eq('id', x.c.id);
          if (e2) throw e2;
        }
      },
      `✓ ${xs.length} ${xs.length === 1 ? 'envío cotejado' : 'envíos cotejados'}${corregir ? ' y corregidos' : ''}: quedó la carga del repartidor, sin duplicar.`,
    );
  }

  async function cambiarDia(xs: Item[], d: string) {
    const ids = xs.map((x) => x.c.id);
    setOcupado(true);
    const { error: e } = await supabase.from('cargas').update({ fecha_retiro: d }).in('id', ids);
    setOcupado(false);
    if (e) return setError(mensajeError(e));
    setCargas((cs) => (cs ?? []).map((c) => (ids.includes(c.id) ? { ...c, fecha_retiro: d } : c)));
    setMarcadas(new Set());
    setMensaje(`✓ ${ids.length} ${ids.length === 1 ? 'envío pasado' : 'envíos pasados'} al ${fechaCorta(d)}.`);
  }

  function eliminar(xs: Item[]) {
    if (!confirm(`¿Eliminar ${xs.length} ${xs.length === 1 ? 'foto cargada' : 'fotos cargadas'} sin asignar? No se puede deshacer.`)) return;
    const ids = xs.map((x) => x.c.id);
    return conAnimacion(
      ids,
      async () => {
        for (let i = 0; i < ids.length; i += 200) {
          const { error: e } = await supabase
            .from('cargas')
            .delete()
            .in('id', ids.slice(i, i + 200));
          if (e) throw e;
        }
      },
      `🗑 ${ids.length} ${ids.length === 1 ? 'eliminada' : 'eliminadas'}.`,
    );
  }

  if (cargas === null) return <div className="tarjeta relleno">Cargando las fotos sin asignar…</div>;

  return (
    <VisorFotos>
      <SubirFotos repartidores={repartidores} yaCargadas={cargas} alGuardar={cargar} />
      {error && (
        <div className="tarjeta relleno" style={{ color: 'var(--rojo, #b3261e)' }}>
          {error}
        </div>
      )}
      {items.length === 0 && !error && (
        <div className="tarjeta relleno vacio">
          🎉 No hay fotos sin asignar. Subilas desde la compu con el botón de arriba, o desde la app: Anotar → sacá o elegí las fotos → «¿Para quién
          son?» → <b>Sin asignar</b>.
        </div>
      )}
      {items.length > 0 && (
        <>
          <div className="tarjeta filtros">
            <select className="campo" aria-label="Día de carga" value={dia} onChange={(e) => setDia(e.target.value)}>
              <option value="">Todos los días</option>
              {dias.map((d) => (
                <option key={d} value={d}>
                  {fechaCorta(d)} ({items.filter((x) => x.c.fecha_retiro === d).length})
                </option>
              ))}
            </select>
            <select className="campo" aria-label="Zona" value={zona} onChange={(e) => setZona(e.target.value)}>
              <option value="">Todas las zonas ({items.length})</option>
              {zonas.map((z) => (
                <option key={z} value={z}>
                  {z} ({items.filter((x) => zonaDe(x.c) === z).length})
                </option>
              ))}
            </select>
            <input
              className="campo"
              placeholder="Buscar dirección o código…"
              value={buscar}
              onChange={(e) => setBuscar(e.target.value)}
              style={{ flex: '1 1 200px' }}
            />
          </div>
          {mensaje && <div style={{ color: 'var(--verde)', fontSize: 14, fontWeight: 600 }}>{mensaje}</div>}

          {yaCargados.length > 0 && (
            <section
              className="tarjeta relleno"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
                borderLeft: '4px solid var(--ambar)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  gap: 10,
                  flexWrap: 'wrap',
                  alignItems: 'center',
                }}
              >
                <h2 style={{ margin: 0, flex: 1 }}>Ya los cargó un repartidor ({yaCargados.length})</h2>
                {coinciden.length > 0 && (
                  <button className="boton primario" disabled={ocupado} onClick={() => unir(coinciden, false)}>
                    ✓ Aprobar los {coinciden.length} que coinciden
                  </button>
                )}
              </div>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--gris)' }}>
                No se duplican: se queda la carga del repartidor y se borra tu foto. Si algo no coincide, elegís cuál vale.
              </p>
              {yaCargados.map((x) => {
                const otro = x.otro as Carga;
                return (
                  <div
                    key={x.c.id}
                    className={saliendo.has(x.c.id) ? 'fila-saliendo' : undefined}
                    style={{
                      border: '1px solid var(--borde-suave)',
                      borderRadius: 12,
                      padding: 12,
                      display: 'flex',
                      gap: 12,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ display: 'flex', gap: 6 }}>
                      <div style={{ textAlign: 'center', fontSize: 11, color: 'var(--gris)' }}>
                        <Miniatura
                          src={x.c.foto_path ? enlaces.get(x.c.foto_path) : null}
                          titulo={`Tu foto · ${x.c.direccion || x.c.codigo}`}
                          tam={56}
                        />
                        <div>tuya</div>
                      </div>
                      <div style={{ textAlign: 'center', fontSize: 11, color: 'var(--gris)' }}>
                        <Miniatura
                          src={otro.foto_path ? enlaces.get(otro.foto_path) : null}
                          titulo={`Foto de ${nombreDe(porId.get(otro.repartidor_id))} · ${otro.direccion || otro.codigo}`}
                          tam={56}
                        />
                        <div>{nombreDe(porId.get(otro.repartidor_id)).split(' ')[0]}</div>
                      </div>
                    </div>
                    <div style={{ flex: '1 1 260px' }}>
                      <div style={{ fontWeight: 600 }}>{x.c.direccion || otro.direccion || x.c.codigo}</div>
                      <div style={{ fontSize: 12, color: 'var(--gris)' }}>
                        Lo cargó {nombreDe(porId.get(otro.repartidor_id))} el {fechaCorta(otro.fecha_retiro)} ·{' '}
                        {x.por === 'foto' ? 'es la misma foto' : x.por === 'direccion' ? 'misma dirección (revisá que sea el mismo)' : x.c.codigo}
                      </div>
                      {x.diferencias.length === 0 ? (
                        <div
                          style={{
                            color: 'var(--verde)',
                            fontSize: 14,
                            marginTop: 6,
                          }}
                        >
                          Coincide con tu foto ✓
                        </div>
                      ) : (
                        <div
                          style={{
                            display: 'grid',
                            gap: 2,
                            marginTop: 6,
                            fontSize: 14,
                          }}
                        >
                          {x.diferencias.map((d) => (
                            <div key={d.campo}>
                              <b>{d.etiqueta}:</b>{' '}
                              <span
                                style={{
                                  color: 'var(--rojo, #b3261e)',
                                  textDecoration: 'line-through',
                                }}
                              >
                                {d.cargado}
                              </span>{' '}
                              →{' '}
                              <span
                                style={{
                                  color: 'var(--verde)',
                                  fontWeight: 600,
                                }}
                              >
                                {d.correcto}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                        justifyContent: 'center',
                      }}
                    >
                      {x.diferencias.length > 0 && (
                        <button className="boton primario chico" disabled={ocupado} onClick={() => unir([x], true)}>
                          Corregir con mi foto
                        </button>
                      )}
                      <button className="boton borde chico" disabled={ocupado} onClick={() => unir([x], false)}>
                        {x.diferencias.length ? `Lo de ${nombreDe(porId.get(otro.repartidor_id))} está bien` : 'Aprobar'}
                      </button>
                      {x.por === 'direccion' && (
                        <button className="enlace" style={{ fontSize: 12 }} onClick={() => setDistintos((d) => new Set(d).add(x.c.id))}>
                          Son envíos distintos
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </section>
          )}

          <div className="asignar-grilla">
            {/* Lista de envíos */}
            <section className="tarjeta tabla">
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '12px 14px', flexWrap: 'wrap' }}>
                <h2 style={{ margin: 0, flex: 1 }}>Envíos sin asignar ({libres.length})</h2>
                <button className="boton borde chico" onClick={() => setMarcadas(todasMarcadas ? new Set() : new Set(libres.map((x) => x.c.id)))}>
                  {todasMarcadas ? 'Desmarcar todos' : 'Marcar todos'}
                </button>
              </div>
              <table style={{ minWidth: 620 }}>
                <thead>
                  <tr>
                    <th style={{ width: 32 }}></th>
                    <th>Destino / envío</th>
                    <th>Zona</th>
                    <th>Estado</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {libres.map((x) => {
                    const falta = !x.c.codigo
                      ? 'Falta identificación'
                      : !x.c.direccion
                        ? 'Sin dirección'
                        : !x.c.partido && !x.c.distancia_cambiada && x.c.tipo !== 'xl'
                          ? 'Elegí la zona'
                          : '';
                    return (
                      <tr
                        key={x.c.id}
                        className={saliendo.has(x.c.id) ? 'fila-saliendo' : undefined}
                        style={marcadas.has(x.c.id) ? { background: 'var(--azul-suave, #eef4ff)' } : undefined}
                      >
                        <td>
                          <input
                            type="checkbox"
                            aria-label={`Marcar ${x.c.direccion || x.c.codigo}`}
                            checked={marcadas.has(x.c.id)}
                            onChange={() =>
                              setMarcadas((m) => {
                                const n = new Set(m);
                                if (n.has(x.c.id)) n.delete(x.c.id);
                                else n.add(x.c.id);
                                return n;
                              })
                            }
                          />
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                            <Miniatura src={x.c.foto_path ? enlaces.get(x.c.foto_path) : null} titulo={x.c.direccion || x.c.codigo || 'Etiqueta'} />
                            <div>
                              <b>{x.c.localidad || x.c.partido || 'Sin localidad'}</b>
                              <div style={{ fontSize: 12, color: 'var(--gris)' }}>
                                {x.c.direccion || 'sin dirección'} · {x.c.codigo ?? 'sin código'} · {fechaCorta(x.c.fecha_retiro)}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className="chips-zona">
                            {(['corto', 'largo', 'xl'] as const).map((z) => {
                              const activo = z === 'xl' ? x.c.tipo === 'xl' : x.c.tipo !== 'xl' && x.c.distancia === z;
                              return (
                                <button key={z} className={activo ? 'activo' : undefined} disabled={ocupado} onClick={() => cambiarZona(x.c, z)}>
                                  {z === 'corto' ? 'Corto' : z === 'largo' ? 'Largo' : 'XL'}
                                </button>
                              );
                            })}
                          </span>
                        </td>
                        <td style={{ fontSize: 13, color: falta ? 'var(--ambar)' : 'var(--verde)', fontWeight: 600 }}>{falta || 'Listo'}</td>
                        <td>
                          <button className="boton borde chico" onClick={() => setEditando(x.c)}>
                            Revisar
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {libres.length === 0 && (
                    <tr>
                      <td colSpan={5} className="vacio">
                        No hay fotos libres con estos filtros
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </section>

            {/* Resumen y asignación */}
            <aside className="tarjeta relleno asignar-resumen">
              <h2 style={{ margin: 0 }}>Resumen</h2>
              <div className="resumen-total">
                <span>{marcadasVisibles.length ? 'Envíos marcados' : 'Envíos sin asignar'}</span>
                <b>{resumen.total}</b>
              </div>
              <table className="resumen-zonas">
                <tbody>
                  <tr>
                    <td>Corto</td>
                    <td>{resumen.corto}</td>
                  </tr>
                  <tr>
                    <td>Largo</td>
                    <td>{resumen.largo}</td>
                  </tr>
                  <tr>
                    <td>XL</td>
                    <td>{resumen.xl}</td>
                  </tr>
                </tbody>
              </table>
              <label className="etiqueta">
                Asignar a
                <select className="campo" value={destinoMasivo} onChange={(e) => setDestinoMasivo(e.target.value)}>
                  <option value="">Elegí el repartidor…</option>
                  {repartidores.map((p) => (
                    <option key={p.id} value={p.id}>
                      {nombreDe(p)}
                    </option>
                  ))}
                </select>
              </label>
              {marcadasVisibles.length === 0 && <div style={{ fontSize: 13, color: 'var(--gris)' }}>Marcá los envíos de la lista que le das.</div>}
              <button
                className="boton primario"
                disabled={!destinoMasivo || marcadasVisibles.length === 0 || ocupado}
                onClick={() => asignar(marcadasVisibles, destinoMasivo, true)}
              >
                🖨 Asignar {marcadasVisibles.length || ''} e imprimir ticket
              </button>
              <button
                className="boton borde"
                disabled={!destinoMasivo || marcadasVisibles.length === 0 || ocupado}
                onClick={() => asignar(marcadasVisibles, destinoMasivo)}
              >
                Asignar sin imprimir
              </button>
              {marcadasVisibles.length > 0 && (
                <details>
                  <summary style={{ cursor: 'pointer', fontSize: 13 }}>Más acciones con los marcados</summary>
                  <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
                    <span style={{ display: 'flex', gap: 6 }}>
                      <input
                        className="campo"
                        type="date"
                        aria-label="Nuevo día de carga"
                        value={nuevoDia}
                        max={hoy()}
                        onChange={(e) => setNuevoDia(e.target.value)}
                      />
                      <button className="boton borde chico" disabled={!nuevoDia || ocupado} onClick={() => cambiarDia(marcadasVisibles, nuevoDia)}>
                        Cambiar el día
                      </button>
                    </span>
                    <button
                      className="boton chico"
                      style={{ background: 'var(--rojo, #b3261e)', color: '#fff' }}
                      disabled={ocupado}
                      onClick={() => eliminar(marcadasVisibles)}
                    >
                      🗑 Eliminar {marcadasVisibles.length}
                    </button>
                  </div>
                </details>
              )}
            </aside>
          </div>
        </>
      )}
      {editando && (
        <EditarCarga
          carga={editando}
          foto={editando.foto_path ? enlaces.get(editando.foto_path) : null}
          repartidores={repartidores}
          onCerrar={() => setEditando(null)}
          onGuardado={() => {
            setEditando(null);
            cargar();
          }}
        />
      )}
    </VisorFotos>
  );
}
