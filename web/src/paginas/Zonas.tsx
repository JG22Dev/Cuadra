import { useMemo, useState, type FormEvent } from 'react';
import { localidades, useDatos } from '../lib/api';
import { mensajeError, supabase } from '../lib/supabase';
import type { Distancia, Localidad } from '../shared';
import { Estado_ } from '../ui/comun';

export function Zonas() {
  const { datos, error, cargando, recargar } = useDatos(localidades, []);
  const [nueva, setNueva] = useState({ nombre: '', partido: '', distancia: 'corto' as Distancia });
  const [errorForm, setErrorForm] = useState('');

  const grupos = useMemo(() => {
    const res: Record<Distancia, Map<string, Localidad[]>> = { corto: new Map(), largo: new Map() };
    for (const l of datos ?? []) {
      const m = res[l.distancia];
      m.set(l.partido, [...(m.get(l.partido) ?? []), l]);
    }
    return res;
  }, [datos]);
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

  async function mover(l: Localidad) {
    const distancia = l.distancia === 'corto' ? 'largo' : 'corto';
    const { error: err } = await supabase.from('localidades').update({ distancia }).eq('id', l.id);
    if (err) return alert(mensajeError(err));
    recargar();
  }

  async function moverPartido(partido: string, distancia: Distancia) {
    const destino = distancia === 'corto' ? 'largo' : 'corto';
    if (!confirm(`¿Pasar todo ${partido} a ${destino}?`)) return;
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
        <h1>Zonas: corto y largo</h1>
        <p className="sub">
          Cuando la app lee la localidad de la etiqueta, sugiere corto o largo según esta lista. El repartidor siempre lo puede cambiar al cargar.
          Tocá una localidad para pasarla al otro lado.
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
          <option value="corto">Corto</option>
          <option value="largo">Largo</option>
        </select>
        <button className="boton primario">+ Agregar localidad</button>
        {errorForm && <span className="error">{errorForm}</span>}
      </form>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 20 }}>
        {(['corto', 'largo'] as Distancia[]).map((d) => (
          <section key={d} className="tarjeta" style={{ overflow: 'hidden' }}>
            <div
              style={{
                padding: '14px 18px',
                display: 'flex',
                justifyContent: 'space-between',
                background: d === 'corto' ? 'var(--azul-suave)' : 'var(--naranja-suave)',
                color: d === 'corto' ? 'var(--azul)' : 'var(--naranja)',
              }}
            >
              <h2 style={{ fontSize: 18 }}>{d === 'corto' ? 'Corto' : 'Largo'}</h2>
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
                      <button className="enlace" style={{ fontSize: 12 }} onClick={() => moverPartido(partido, d)}>
                        pasar todo a {d === 'corto' ? 'largo' : 'corto'}
                      </button>
                    </span>
                  </div>
                  <div className="chips">
                    {lista.map((l) => (
                      <span
                        key={l.id}
                        className="chip"
                        style={
                          d === 'corto'
                            ? { background: '#f0f4ff', color: '#1a3fa8', border: '1px solid #d3deff' }
                            : { background: '#fff5ef', color: '#9a3208', border: '1px solid #ffd9c4' }
                        }
                      >
                        <button title={`Pasar a ${d === 'corto' ? 'largo' : 'corto'}`} onClick={() => mover(l)} style={{ fontSize: 13 }}>
                          {l.nombre}
                        </button>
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
