// Ventanita para revisar y corregir cualquier envío: la foto al lado y todos los datos editables.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { localidades, nombreDe, useDatos } from '../lib/api';
import { mensajeError, supabase } from '../lib/supabase';
import {
  ETIQUETA_ESTADO,
  ETIQUETA_TIPO,
  ETIQUETA_ZONA,
  SUB_ZONA,
  ZONAS,
  buscarZona,
  hoy,
  type Carga,
  type Distancia,
  type Estado,
  type Perfil,
  type Tipo,
} from '../shared';

export function EditarCarga({
  carga,
  foto,
  repartidores,
  onCerrar,
  onGuardado,
}: {
  carga: Carga;
  foto?: string | null;
  repartidores: Perfil[];
  onCerrar: () => void;
  onGuardado: (c: Carga | null) => void; // null = se borró
}) {
  const zonas = useDatos(localidades, []);
  const [v, setV] = useState({
    fecha_retiro: carga.fecha_retiro,
    direccion: carga.direccion ?? '',
    localidad: carga.localidad ?? '',
    partido: carga.partido ?? '',
    distancia: carga.distancia,
    tipo: carga.tipo,
    estado: carga.estado,
    repartidor_id: carga.repartidor_id,
    nota: carga.nota ?? '',
  });
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [zoom, setZoom] = useState(false);
  const cambiar = <K extends keyof typeof v>(k: K, valor: (typeof v)[K]) => setV((x) => ({ ...x, [k]: valor }));

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar();
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [onCerrar]);

  /** Al cambiar la localidad, busca el partido y si es corto o largo (como la app). */
  function cambiarLocalidad(texto: string) {
    const z = buscarZona(texto, zonas.datos ?? []);
    setV((x) => ({ ...x, localidad: texto, ...(z ? { partido: z.partido, distancia: z.distancia } : {}) }));
  }

  async function guardar() {
    setOcupado(true);
    setError('');
    const cambios: Partial<Carga> = { ...v };
    if (v.distancia !== carga.distancia) cambios.distancia_cambiada = true;
    if (v.estado !== carga.estado) cambios.fecha_entrega = v.estado === 'entregado' ? (carga.fecha_entrega ?? hoy()) : null;
    if (v.repartidor_id !== carga.repartidor_id && carga.por_asignar) cambios.por_asignar = false;
    const { error: e } = await supabase.from('cargas').update(cambios).eq('id', carga.id);
    setOcupado(false);
    if (e) return setError(mensajeError(e));
    onGuardado({ ...carga, ...cambios });
  }

  async function borrar() {
    if (!confirm(`¿Borrar el envío "${carga.direccion || carga.codigo}"? No se puede deshacer.`)) return;
    setOcupado(true);
    const { error: e } = await supabase.from('cargas').delete().eq('id', carga.id);
    setOcupado(false);
    if (e) return setError(mensajeError(e));
    onGuardado(null);
  }

  return createPortal(
    <div className="visor-fondo" role="dialog" aria-modal="true" aria-label="Editar envío" onClick={onCerrar}>
      <div className="editor" onClick={(e) => e.stopPropagation()}>
        <div className="editor-cabeza">
          <b style={{ flex: 1 }}>Editar envío {carga.codigo ? `· ${carga.codigo}` : ''}</b>
          <button className="visor-x" style={{ background: 'var(--borde-suave, #eef0f4)', color: 'inherit' }} aria-label="Cerrar" onClick={onCerrar}>
            ✕
          </button>
        </div>
        <div className="editor-cuerpo">
          <div className={zoom ? 'editor-foto con-zoom' : 'editor-foto'}>
            {foto ? (
              <img src={foto} alt="Foto de la etiqueta" onClick={() => setZoom((z) => !z)} title={zoom ? 'Achicar' : 'Agrandar'} />
            ) : (
              <div className="vacio">Sin foto</div>
            )}
          </div>
          <div className="editor-campos">
            <label className="etiqueta">
              Día de carga
              <input className="campo" type="date" value={v.fecha_retiro} max={hoy()} onChange={(e) => cambiar('fecha_retiro', e.target.value)} />
            </label>
            <label className="etiqueta">
              Repartidor
              <select className="campo" value={v.repartidor_id} onChange={(e) => cambiar('repartidor_id', e.target.value)}>
                {carga.por_asignar && <option value={carga.repartidor_id}>Sin asignar</option>}
                {repartidores.map((p) => (
                  <option key={p.id} value={p.id}>
                    {nombreDe(p)}
                  </option>
                ))}
              </select>
            </label>
            <label className="etiqueta" style={{ gridColumn: '1 / -1' }}>
              Dirección
              <input className="campo" value={v.direccion} onChange={(e) => cambiar('direccion', e.target.value)} />
            </label>
            <label className="etiqueta">
              Localidad
              <input className="campo" value={v.localidad} onChange={(e) => cambiarLocalidad(e.target.value)} />
            </label>
            <label className="etiqueta">
              Partido
              <input className="campo" value={v.partido} onChange={(e) => cambiar('partido', e.target.value)} />
            </label>
            <label className="etiqueta">
              Zona
              <select className="campo" value={v.distancia} onChange={(e) => cambiar('distancia', e.target.value as Distancia)}>
                {ZONAS.map((z) => (
                  <option key={z} value={z}>
                    {ETIQUETA_ZONA[z]} · {SUB_ZONA[z]}
                  </option>
                ))}
              </select>
            </label>
            <label className="etiqueta">
              Tipo
              <select className="campo" value={v.tipo} onChange={(e) => cambiar('tipo', e.target.value as Tipo)}>
                {(['flex', 'turbo', 'particular', ...(carga.tipo === 'xl' ? ['xl'] : [])] as Tipo[]).map((t) => (
                  <option key={t} value={t}>
                    {ETIQUETA_TIPO[t]}
                  </option>
                ))}
              </select>
            </label>
            <label className="etiqueta">
              Estado
              <select className="campo" value={v.estado} onChange={(e) => cambiar('estado', e.target.value as Estado)}>
                {(['pendiente', 'entregado', 'ausente', 'rechazado', 'devuelto'] as Estado[]).map((x) => (
                  <option key={x} value={x}>
                    {ETIQUETA_ESTADO[x]}
                  </option>
                ))}
              </select>
            </label>
            <label className="etiqueta">
              Nota
              <input className="campo" value={v.nota} onChange={(e) => cambiar('nota', e.target.value)} />
            </label>
            {error && <div style={{ gridColumn: '1 / -1', color: 'var(--rojo, #b3261e)' }}>{error}</div>}
            <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <button className="boton primario" disabled={ocupado} onClick={guardar}>
                {ocupado ? 'Guardando…' : 'Guardar cambios'}
              </button>
              <button className="boton borde" disabled={ocupado} onClick={onCerrar}>
                Cancelar
              </button>
              <span style={{ flex: 1 }} />
              <button className="enlace" style={{ color: 'var(--rojo, #b3261e)' }} disabled={ocupado} onClick={borrar}>
                Borrar envío
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
