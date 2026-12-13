// Subir fotos de etiquetas desde la compu (fotos sueltas, ZIP o RAR) y dejarlas sin asignar o dárselas a alguien.
import { useState, type DragEvent } from 'react';
import { expandirArchivos, leerFotoCompu, type FotoLeida } from '../lib/fotosCompu';
import { localidades, nombreDe, useDatos } from '../lib/api';
import { mensajeError, supabase } from '../lib/supabase';
import { Miniatura, useEnlaceLocal } from '../ui/VistaFoto';
import { ETIQUETA_ZONA, ZONAS, compararCarga, fechaCorta, hoy, type Carga, type Diferencia, type Distancia, type Perfil } from '../shared';

interface Fila {
  id: string;
  nombre: string;
  estado: 'esperando' | 'leyendo' | 'lista' | 'repetida' | 'ya' | 'error' | 'guardada';
  /** (estado 'ya') lo que no coincide con lo que cargó el repartidor */
  diferencias?: Diferencia[];
  motivo?: string;
  leida?: FotoLeida;
}

export function SubirFotos({ repartidores, yaCargadas, alGuardar }: { repartidores: Perfil[]; yaCargadas: Carga[]; alGuardar: () => void }) {
  const zonas = useDatos(localidades, []);
  const [abierto, setAbierto] = useState(false);
  const [filas, setFilas] = useState<Fila[]>([]);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [destino, setDestino] = useState(''); // '' = sin asignar
  const [dia, setDia] = useState(hoy()); // día de carga (por si las cargás después)
  const [modoDia, setModoDia] = useState<'foto' | 'fijo'>('foto');
  const [ocupado, setOcupado] = useState(false);
  const [arrastrando, setArrastrando] = useState(false);
  const [mensaje, setMensaje] = useState('');

  const cambiar = (id: string, cambio: Partial<Fila>) => setFilas((fs) => fs.map((f) => (f.id === id ? { ...f, ...cambio } : f)));

  async function procesar(archivos: File[]) {
    if (!archivos.length) return;
    setOcupado(true);
    setMensaje('');
    const { fotos, avisos: av } = await expandirArchivos(archivos);
    setAvisos(av);
    const nuevas: Fila[] = fotos.map((f) => ({
      id: crypto.randomUUID(),
      nombre: f.nombre,
      estado: 'esperando',
    }));
    setFilas((fs) => [...fs, ...nuevas]);
    // Huellas y códigos que ya están: en Cuadra sin asignar, o leídos antes en esta misma tanda.
    const huellas = new Set(yaCargadas.map((c) => c.foto_hash).filter(Boolean));
    const codigos = new Set(yaCargadas.map((c) => c.codigo).filter(Boolean));
    for (const f of filas) {
      if (f.leida?.huella) huellas.add(f.leida.huella);
      if (f.leida?.codigo) codigos.add(f.leida.codigo);
    }
    let yaEsta: Carga | null = null;
    for (const [i, foto] of fotos.entries()) {
      const id = nuevas[i].id;
      cambiar(id, { estado: 'leyendo' });
      try {
        const leida = await leerFotoCompu(foto, zonas.datos ?? []);
        if (huellas.has(leida.huella))
          cambiar(id, {
            estado: 'repetida',
            motivo: 'Es la misma foto que otra ya cargada',
            leida,
          });
        else if (leida.codigo && codigos.has(leida.codigo))
          cambiar(id, {
            estado: 'repetida',
            motivo: 'Ese código ya está cargado sin asignar',
            leida,
          });
        else if ((yaEsta = await buscarYaCargada(leida))) {
          const ref = {
            direccion: leida.direccion || undefined,
            localidad: leida.partido ? leida.localidad : undefined,
            partido: leida.partido || undefined,
            distancia: leida.partido ? leida.distancia : undefined,
          };
          cambiar(id, {
            estado: 'ya',
            motivo: `Ya lo cargó ${nombreDe(repartidores.find((p) => p.id === yaEsta?.repartidor_id))} el ${fechaCorta(yaEsta.fecha_retiro)}`,
            diferencias: compararCarga(yaEsta, ref).filter((d) => d.importante),
            leida,
          });
        } else
          cambiar(id, {
            estado: 'lista',
            motivo: leida.revisar ? leida.motivo : '',
            leida,
          });
        huellas.add(leida.huella);
        if (leida.codigo) codigos.add(leida.codigo);
      } catch (e) {
        cambiar(id, { estado: 'error', motivo: mensajeError(e) });
      }
    }
    setOcupado(false);
  }

  /** ¿Un repartidor ya cargó este envío (mismo código o la misma foto)? Así no se duplica. */
  async function buscarYaCargada(l: FotoLeida): Promise<Carga | null> {
    const filtros = [`foto_hash.eq.${l.huella}`];
    if (l.codigo && /^[\w-]+$/.test(l.codigo)) filtros.push(`codigo.eq.${l.codigo}`);
    const { data } = await supabase.from('cargas').select('*').eq('por_asignar', false).or(filtros.join(',')).limit(1);
    return ((data ?? []) as Carga[])[0] ?? null;
  }

  async function guardar() {
    const listas = filas.filter((f) => f.estado === 'lista' && f.leida);
    if (!listas.length) return;
    setOcupado(true);
    setMensaje('');
    const { data: u } = await supabase.auth.getUser();
    const miId = u.user?.id;
    if (!miId) return setOcupado(false);
    let bien = 0;
    for (const f of listas) {
      const l = f.leida as FotoLeida;
      const client_id = crypto.randomUUID();
      try {
        const foto_path = `${miId}/${client_id}.jpg`;
        const { error: e1 } = await supabase.storage.from('etiquetas').upload(foto_path, l.jpeg, {
          contentType: 'image/jpeg',
          upsert: true,
        });
        if (e1) throw e1;
        const { error: e2 } = await supabase.from('cargas').insert({
          client_id,
          repartidor_id: destino || miId,
          por_asignar: !destino,
          codigo: l.codigo,
          direccion: l.direccion,
          localidad: l.localidad,
          partido: l.partido,
          tipo: l.tipo,
          distancia: l.distancia,
          distancia_cambiada: false,
          estado: 'pendiente',
          fecha_retiro: diaDe(l),
          fecha_entrega: null,
          nota: '',
          foto_path,
          foto_hash: l.huella,
        });
        if (e2) throw e2;
        cambiar(f.id, { estado: 'guardada' });
        bien++;
      } catch (e) {
        const t = mensajeError(e);
        cambiar(f.id, {
          estado: 'error',
          motivo: /por_asignar/.test(t) ? 'Falta correr la migración 007 en Supabase' : t,
        });
      }
    }
    setMensaje(
      `✓ ${bien} ${bien === 1 ? 'foto guardada' : 'fotos guardadas'}${destino ? ` para ${nombreDe(repartidores.find((p) => p.id === destino))}` : ' sin asignar'}.`,
    );
    setOcupado(false);
    alGuardar();
  }

  function soltar(e: DragEvent) {
    e.preventDefault();
    setArrastrando(false);
    procesar([...e.dataTransfer.files]);
  }

  /** El día de cada envío: el que elegiste, o el día en que se sacó la foto (nunca uno futuro). */
  const hace30 = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const diaDe = (l: FotoLeida) => (modoDia === 'fijo' ? dia : l.fechaFoto && l.fechaFoto <= hoy() && l.fechaFoto >= hace30 ? l.fechaFoto : hoy());
  const cuenta = (e: Fila['estado']) => filas.filter((f) => f.estado === e).length;
  const leidas = filas.filter((f) => f.estado !== 'esperando' && f.estado !== 'leyendo').length;
  const pendientesDeLeer = cuenta('esperando') + cuenta('leyendo');

  if (!abierto) {
    return (
      <button className="boton borde" style={{ alignSelf: 'flex-start' }} onClick={() => setAbierto(true)}>
        💻 Subir fotos desde la compu (fotos, ZIP o RAR)
      </button>
    );
  }

  return (
    <section className="tarjeta relleno" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div
        style={{
          display: 'flex',
          gap: 10,
          alignItems: 'center',
          flexWrap: 'wrap',
        }}
      >
        <h2 style={{ margin: 0, flex: 1 }}>Subir fotos desde la compu</h2>
        <button className="enlace" onClick={() => setAbierto(false)} disabled={ocupado}>
          cerrar
        </button>
      </div>
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setArrastrando(true);
        }}
        onDragLeave={() => setArrastrando(false)}
        onDrop={soltar}
        style={{
          border: `2px dashed ${arrastrando ? 'var(--azul)' : '#b9c0cb'}`,
          background: arrastrando ? 'var(--azul-suave, #eef4ff)' : undefined,
          borderRadius: 14,
          padding: 20,
          textAlign: 'center',
          cursor: 'pointer',
        }}
      >
        <div style={{ fontWeight: 600 }}>Arrastrá acá las fotos, o un ZIP / RAR con las fotos adentro</div>
        <div style={{ fontSize: 13, color: 'var(--gris)' }}>o tocá para elegirlas. Leo el QR y la dirección de cada etiqueta, como la app.</div>
        <input
          type="file"
          multiple
          accept="image/*,.zip,.rar"
          style={{ display: 'none' }}
          disabled={ocupado}
          onChange={(e) => {
            procesar([...(e.target.files ?? [])]);
            e.target.value = '';
          }}
        />
      </label>

      {avisos.length > 0 && (
        <ul
          style={{
            margin: 0,
            paddingLeft: 18,
            fontSize: 13,
            color: 'var(--ambar)',
          }}
        >
          {avisos.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      )}

      {filas.length > 0 && (
        <>
          <div style={{ fontSize: 14 }}>
            {pendientesDeLeer > 0 ? (
              <b>
                Leyendo {leidas + 1} de {filas.length}… (la primera tarda un poco más)
              </b>
            ) : (
              <>
                <b>{cuenta('lista')}</b> listas · {cuenta('repetida')} repetidas · {cuenta('ya')} ya cargadas por el equipo · {cuenta('error')} con
                error · {cuenta('guardada')} guardadas
              </>
            )}
          </div>
          <div className="tabla" style={{ maxHeight: 360, overflow: 'auto' }}>
            <table style={{ minWidth: 640 }}>
              <thead>
                <tr>
                  <th>Foto</th>
                  <th>Dirección</th>
                  <th>Zona</th>
                  <th>Día</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((f) => (
                  <tr
                    key={f.id}
                    style={{
                      opacity: f.estado === 'repetida' || f.estado === 'guardada' ? 0.55 : 1,
                    }}
                  >
                    <td style={{ fontSize: 12 }}>
                      <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <MiniaturaLocal datos={f.leida?.jpeg} titulo={f.leida?.direccion || f.nombre} />
                        <span>{f.nombre}</span>
                      </span>
                      {f.leida?.codigo && <div style={{ color: 'var(--gris)' }}>{f.leida.codigo}</div>}
                    </td>
                    <td>
                      {f.estado === 'lista' && f.leida ? (
                        <input
                          className="campo"
                          style={{ minHeight: 32 }}
                          value={f.leida.direccion}
                          placeholder="Sin dirección (solo QR)"
                          onChange={(e) =>
                            cambiar(f.id, {
                              leida: {
                                ...(f.leida as FotoLeida),
                                direccion: e.target.value,
                              },
                            })
                          }
                        />
                      ) : (
                        f.leida?.direccion || '—'
                      )}
                    </td>
                    <td>
                      {f.leida ? (
                        <>
                          {f.leida.localidad || '—'}
                          {f.estado === 'lista' ? (
                            <select
                              className="campo"
                              style={{ minHeight: 30, marginLeft: 6 }}
                              aria-label="Zona"
                              value={f.leida.distancia}
                              onChange={(e) =>
                                cambiar(f.id, {
                                  leida: {
                                    ...(f.leida as FotoLeida),
                                    distancia: e.target.value as Distancia,
                                  },
                                })
                              }
                            >
                              {ZONAS.map((z) => (
                                <option key={z} value={z}>
                                  {ETIQUETA_ZONA[z]}
                                </option>
                              ))}
                            </select>
                          ) : null}
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td style={{ fontSize: 13, whiteSpace: 'nowrap' }}>{f.leida ? fechaCorta(diaDe(f.leida)) : '—'}</td>
                    <td style={{ fontSize: 13 }}>
                      {f.estado === 'esperando' && <span style={{ color: 'var(--gris)' }}>en espera</span>}
                      {f.estado === 'leyendo' && <span>leyendo…</span>}
                      {f.estado === 'lista' && (
                        <span
                          style={{
                            color: f.motivo ? 'var(--ambar)' : 'var(--verde)',
                          }}
                        >
                          {f.motivo || 'lista ✓'}
                        </span>
                      )}
                      {f.estado === 'repetida' && <span style={{ color: 'var(--ambar)' }}>{f.motivo} (no se guarda)</span>}
                      {f.estado === 'ya' && (
                        <span style={{ color: 'var(--ambar)' }}>
                          {f.motivo} (no se duplica)
                          {f.diferencias?.length ? (
                            <span style={{ display: 'block', fontSize: 12 }}>
                              Distinto: {f.diferencias.map((d) => `${d.etiqueta} ${d.cargado} → ${d.correcto}`).join(' · ')}. Corregilo en el Panel →
                              Editar.
                            </span>
                          ) : (
                            <span style={{ display: 'block', fontSize: 12, color: 'var(--verde)' }}>Coincide ✓</span>
                          )}
                        </span>
                      )}
                      {f.estado === 'error' && <span style={{ color: 'var(--rojo, #b3261e)' }}>{f.motivo}</span>}
                      {f.estado === 'guardada' && <span style={{ color: 'var(--verde)' }}>guardada ✓</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div
            className="filtros"
            style={{
              display: 'flex',
              gap: 10,
              flexWrap: 'wrap',
              alignItems: 'center',
            }}
          >
            <label className="etiqueta" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              Día de carga
              <select className="campo" value={modoDia} onChange={(e) => setModoDia(e.target.value as 'foto' | 'fijo')}>
                <option value="foto">El día en que se sacó cada foto</option>
                <option value="fijo">Todas el mismo día…</option>
              </select>
              {modoDia === 'fijo' && (
                <input className="campo" type="date" value={dia} max={hoy()} onChange={(e) => setDia(e.target.value || hoy())} />
              )}
            </label>
            <label className="etiqueta" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              ¿Para quién son?
              <select className="campo" value={destino} onChange={(e) => setDestino(e.target.value)}>
                <option value="">Sin asignar (las repartís abajo)</option>
                {repartidores.map((p) => (
                  <option key={p.id} value={p.id}>
                    {nombreDe(p)}
                  </option>
                ))}
              </select>
            </label>
            <button className="boton primario" disabled={ocupado || cuenta('lista') === 0} onClick={guardar}>
              {ocupado && pendientesDeLeer === 0 ? 'Guardando…' : `Guardar ${cuenta('lista')} ${cuenta('lista') === 1 ? 'foto' : 'fotos'}`}
            </button>
            {filas.length > 0 && !ocupado && (
              <button
                className="enlace"
                onClick={() => {
                  setFilas([]);
                  setAvisos([]);
                  setMensaje('');
                }}
              >
                limpiar lista
              </button>
            )}
          </div>
          {mensaje && <div style={{ color: 'var(--verde)', fontWeight: 600 }}>{mensaje}</div>}
        </>
      )}
    </section>
  );
}

function MiniaturaLocal({ datos, titulo }: { datos?: Blob; titulo: string }) {
  return <Miniatura src={useEnlaceLocal(datos)} titulo={titulo} />;
}
