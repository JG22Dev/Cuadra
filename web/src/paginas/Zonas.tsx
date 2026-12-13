import { useMemo, useState, type FormEvent } from 'react';
import { localidades, useDatos } from '../lib/api';
import { mensajeError, supabase } from '../lib/supabase';
import { ETIQUETA_ZONA, SUB_ZONA, ZONAS, normalizar, type Distancia, type Localidad } from '../shared';
import { Estado_ } from '../ui/comun';

export function Zonas() {
  const { datos, error, cargando, recargar } = useDatos(localidades, []);
  const [nueva, setNueva] = useState({ nombre: '', partido: '', distancia: 'corto' as Distancia });
  const [errorForm, setErrorForm] = useState('');
  const [buscar, setBuscar] = useState('');
  const [moviendo, setMoviendo] = useState<number | null>(null);

  const grupos = useMemo(() => {
    const res: Record<Distancia, Map<string, Localidad[]>> = { caba: new Map(), corto: new Map(), largo: new Map(), xl: new Map() };
    const b = normalizar(buscar);
    for (const l of datos ?? []) {
      if (b && !normalizar(`${l.nombre} ${l.partido}`).includes(b)) continue;
      const m = res[l.distancia];
      m.set(l.partido, [...(m.get(l.partido) ?? []), l]);
    }
    return res;
  }, [datos, buscar]);
  const partidos = useMemo(() => [...new Set((datos ?? []).map((l) => l.partido))].sort(), [datos]);

  async function agregar(e: FormEvent) {
    e.preventDefault();
    setErrorForm('');
    const { error: err } = await supabase
      .from('localidades')
      .insert({ nombre: nueva.nombre.trim(), partido: nueva.partido.trim(), distancia: nueva.distancia });
    if (err) return setErrorForm(mensajeError(err));
    setNueva((n) => ({ ...n, nombre: '' }));
    recargar();
  }

  async function mover(l: Localidad, distancia: Distancia) {
    setMoviendo(null);
    if (distancia === l.distancia) return;
    const { error: err } = await supabase.from('localidades').update({ distancia }).eq('id', l.id);
    if (err) return alert(mensajeError(err));
    recargar();
  }

  async function moverPartido(partido: string, destino: Distancia) {
    if (!confirm(`¿Pasar todo ${partido} a ${ETIQUETA_ZONA[destino]}?`)) return;
    const { error: err } = await supabase.from('localidades').update({ distancia: destino }).eq('partido', partido);
    if (err) return alert(mensajeError(err));
    recargar();
  }

  async function borrar(l: Localidad) {
    if (!confirm(`¿Sacar ${l.nombre} de la lista?`)) return;
    const { error: err } = await supabase.from('localidades').delete().eq('id', l.id);
    if (err) return alert(mensajeError(err));
    recargar();
  }

  return (
    <>
      <div>
        <h1>Guía de zonas</h1>
        <p className="sub">
          Cuatro zonas, como la logística: <b>CABA</b>, <b>Corto</b> (GBA 1), <b>Largo</b> (GBA 2) y <b>XL</b> (GBA 3). Cuando se lee la localidad de
          una etiqueta, se clasifica según esta lista (siempre se puede cambiar a mano). Tocá una localidad para pasarla a otra zona.
        </p>
      </div>
      <Estado_ cargando={cargando} error={error} />

      <form className="tarjeta filtros" onSubmit={agregar}>
        <input
          className="campo"
          placeholder="Localidad (ej: Gerli)"
          aria-label="Localidad"
          value={nueva.nombre}
          onChange={(e) => setNueva({ ...nueva, nombre: e.target.value })}
          required
        />
        <input
          className="campo"
          placeholder="Partido"
          aria-label="Partido"
          list="partidos"
          value={nueva.partido}
          onChange={(e) => setNueva({ ...nueva, partido: e.target.value })}
          required
        />
        <datalist id="partidos">
          {partidos.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
        <select
          className="campo"
          aria-label="Distancia"
          value={nueva.distancia}
          onChange={(e) => setNueva({ ...nueva, distancia: e.target.value as Distancia })}
        >
          {ZONAS.map((z) => (
            <option key={z} value={z}>
              {ETIQUETA_ZONA[z]} · {SUB_ZONA[z]}
            </option>
          ))}
        </select>
        <button className="boton primario">+ Agregar localidad</button>
        {errorForm && <span className="error">{errorForm}</span>}
      </form>
      <input className="campo" placeholder="Buscar localidad o partido (ej: Villa Rosa)" value={buscar} onChange={(e) => setBuscar(e.target.value)} />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16, alignItems: 'start' }}>
        {ZONAS.map((d) => (
          <section key={d} className="tarjeta" style={{ overflow: 'hidden' }}>
            <div
              style={{
                padding: '14px 18px',
                display: 'flex',
                justifyContent: 'space-between',
              }}
              className={`p-${d}`}
            >
              <h2 style={{ fontSize: 18 }}>
                {ETIQUETA_ZONA[d]} <span style={{ fontSize: 13, fontWeight: 400 }}>· {SUB_ZONA[d]}</span>
              </h2>
              <span style={{ fontSize: 13 }}>{grupos[d].size} partidos</span>
            </div>
            <div style={{ padding: '4px 18px 16px' }}>
              {[...grupos[d].entries()].map(([partido, lista]) => (
                <div
                  key={partido}
                  style={{ padding: '12px 0', borderBottom: '1px solid var(--borde-suave)', display: 'flex', flexDirection: 'column', gap: 8 }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                    <strong>{partido}</strong>
                    <span style={{ fontSize: 12, color: 'var(--gris)' }}>
                      {lista.some((l) => l.parcial) ? 'Una parte' : 'Todo el partido'} ·{' '}
                      <select
                        className="campo"
                        style={{ minHeight: 26, fontSize: 12, padding: '0 4px' }}
                        aria-label={`Pasar todo ${partido} a otra zona`}
                        value=""
                        onChange={(e) => e.target.value && moverPartido(partido, e.target.value as Distancia)}
                      >
                        <option value="">pasar todo a…</option>
                        {ZONAS.filter((z) => z !== d).map((z) => (
                          <option key={z} value={z}>
                            {ETIQUETA_ZONA[z]}
                          </option>
                        ))}
                      </select>
                    </span>
                  </div>
                  <div className="chips">
                    {lista.map((l) => (
                      <span key={l.id} className={`chip p-${d}`}>
                        {moviendo === l.id ? (
                          <select
                            autoFocus
                            className="campo"
                            style={{ minHeight: 24, fontSize: 12 }}
                            value={l.distancia}
                            onBlur={() => setMoviendo(null)}
                            onChange={(e) => mover(l, e.target.value as Distancia)}
                          >
                            {ZONAS.map((z) => (
                              <option key={z} value={z}>
                                {ETIQUETA_ZONA[z]}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <button title="Pasar a otra zona" onClick={() => setMoviendo(l.id)} style={{ fontSize: 13 }}>
                            {l.nombre}
                          </button>
                        )}
                        <button aria-label={`Sacar ${l.nombre}`} onClick={() => borrar(l)}>
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              ))}
              {grupos[d].size === 0 && <div className="vacio">Sin localidades</div>}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
