import { useMemo, useState } from 'react';
import { cargasEntre, nombreDe, perfiles, useDatos } from '../lib/api';
import { diaSemana, fechaCorta, finSemana, hoy, inicioSemana, rango, sumarDias, type Carga } from '../shared';
import { Estado_, Kpi } from '../ui/comun';

const COLORES = ['#1F4FD1', '#0E7C7B', '#7A3FD1', '#C2410C', '#B8860B', '#BE185D'];
const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

type Vista = 'semanas' | 'meses';

export function Graficos() {
  const [vista, setVista] = useState<Vista>('semanas');
  const hasta = finSemana(hoy());
  const desde = vista === 'semanas' ? inicioSemana(sumarDias(hoy(), -7 * 4)) : rango('mes', sumarDias(hoy(), -150))[0];
  const equipo = useDatos(perfiles, []);
  const { datos, error, cargando } = useDatos(() => cargasEntre(desde, hasta), [desde, hasta]);
  const cargas = useMemo(() => datos ?? [], [datos]);
  const porId = new Map((equipo.datos ?? []).map((p) => [p.id, p]));

  const grupos = useMemo(() => {
    const clave = (c: Carga) => (vista === 'semanas' ? inicioSemana(c.fecha_retiro) : c.fecha_retiro.slice(0, 7));
    const claves = [...new Set(cargas.map(clave))].sort();
    const repartidores = [...new Set(cargas.map((c) => c.repartidor_id))];
    const valores = claves.map((k) => ({
      k,
      etiqueta: vista === 'semanas' ? `${fechaCorta(k).slice(4)}–${fechaCorta(finSemana(k)).slice(4)}` : k.split('-').reverse().join('/'),
      por: repartidores.map((id) => cargas.filter((c) => clave(c) === k && c.repartidor_id === id).length),
    }));
    const max = Math.max(1, ...valores.flatMap((v) => v.por));
    return { valores, repartidores, max };
  }, [cargas, vista]);

  const zonas = useMemo(() => {
    const m = new Map<string, { n: number; largo: boolean }>();
    for (const c of cargas) {
      const p = c.partido || 'Sin partido';
      const x = m.get(p) ?? { n: 0, largo: c.distancia === 'largo' };
      x.n++;
      m.set(p, x);
    }
    const lista = [...m.entries()].sort((a, b) => b[1].n - a[1].n);
    return { lista, max: Math.max(1, ...lista.map(([, v]) => v.n)) };
  }, [cargas]);

  const kpis = useMemo(() => {
    const dias = new Set(cargas.map((c) => c.fecha_retiro)).size || 1;
    const porDia = new Map<number, number>();
    for (const c of cargas) porDia.set(diaSemana(c.fecha_retiro), (porDia.get(diaSemana(c.fecha_retiro)) ?? 0) + 1);
    const mejor = [...porDia.entries()].sort((a, b) => b[1] - a[1])[0];
    const pct = (n: number) => (cargas.length ? `${Math.round((n / cargas.length) * 100)}%` : '—');
    return {
      promedio: Math.round(cargas.length / dias),
      largos: pct(cargas.filter((c) => c.distancia === 'largo').length),
      noEntregados: pct(cargas.filter((c) => c.estado !== 'entregado').length),
      mejor: mejor ? DIAS[mejor[0]] : '—',
    };
  }, [cargas]);

  return (
    <>
      <div className="encabezado">
        <h1>Gráficos</h1>
        <div className="segmento" role="tablist">
          <button role="tab" aria-selected={vista === 'semanas'} className={vista === 'semanas' ? 'activo' : ''} onClick={() => setVista('semanas')}>
            Últimas 5 semanas
          </button>
          <button role="tab" aria-selected={vista === 'meses'} className={vista === 'meses' ? 'activo' : ''} onClick={() => setVista('meses')}>
            Últimos 6 meses
          </button>
        </div>
      </div>
      <Estado_ cargando={cargando && !datos} error={error} />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: 20 }}>
        <section className="tarjeta relleno" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <h2>Paquetes por {vista === 'semanas' ? 'semana' : 'mes'}</h2>
            <div style={{ display: 'flex', gap: 14, fontSize: 12, flexWrap: 'wrap' }}>
              {grupos.repartidores.map((id, i) => (
                <span key={id} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 2, background: COLORES[i % COLORES.length] }} />
                  {nombreDe(porId.get(id))}
                </span>
              ))}
            </div>
          </div>
          <div
            style={{ height: 260, display: 'flex', alignItems: 'flex-end', gap: 18, borderBottom: '1px solid #d5dae1', padding: '0 6px' }}
            role="img"
            aria-label="Gráfico de barras de paquetes por repartidor"
          >
            {grupos.valores.map((v) => (
              <div key={v.k} style={{ flex: '1 1 0', height: '100%', display: 'flex', gap: 4, alignItems: 'flex-end', justifyContent: 'center' }}>
                {v.por.map((n, i) => (
                  <div
                    key={i}
                    style={{
                      flex: 1,
                      maxWidth: 40,
                      height: '100%',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'flex-end',
                      alignItems: 'center',
                    }}
                  >
                    <span style={{ fontSize: 11, color: 'var(--gris-oscuro)' }}>{n || ''}</span>
                    <div
                      style={{
                        width: '100%',
                        height: `${(n / grupos.max) * 88}%`,
                        background: COLORES[i % COLORES.length],
                        borderRadius: '4px 4px 0 0',
                      }}
                    />
                  </div>
                ))}
              </div>
            ))}
            {grupos.valores.length === 0 && (
              <div className="vacio" style={{ width: '100%' }}>
                Sin datos todavía
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: 18, padding: '0 6px', fontSize: 12, color: 'var(--gris)' }}>
            {grupos.valores.map((v) => (
              <span key={v.k} style={{ flex: '1 1 0', textAlign: 'center' }}>
                {v.etiqueta}
              </span>
            ))}
          </div>
        </section>

        <section className="tarjeta relleno" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2>Paquetes por partido</h2>
          {zonas.lista.map(([p, v]) => (
            <div key={p} style={{ display: 'grid', gridTemplateColumns: '140px 1fr 48px', alignItems: 'center', gap: 10, fontSize: 14 }}>
              <span>{p}</span>
              <div style={{ height: 18, background: 'var(--borde-suave)', borderRadius: 4 }}>
                <div style={{ height: 18, borderRadius: 4, width: `${(v.n / zonas.max) * 100}%`, background: v.largo ? '#E2621F' : '#3B6CF0' }} />
              </div>
              <span style={{ textAlign: 'right', fontWeight: 600 }}>{v.n}</span>
            </div>
          ))}
          {zonas.lista.length === 0 && <div className="vacio">Sin datos todavía</div>}
          <div style={{ display: 'flex', gap: 14, fontSize: 12 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 10, height: 10, borderRadius: 2, background: '#3B6CF0' }} />
              Corto
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 10, height: 10, borderRadius: 2, background: '#E2621F' }} />
              Largo
            </span>
          </div>
        </section>
      </div>

      <div className="kpis">
        <Kpi t="Promedio por día" v={kpis.promedio} />
        <Kpi t="Largos sobre el total" v={kpis.largos} />
        <Kpi t="No entregados" v={kpis.noEntregados} />
        <Kpi t="Día con más paquetes" v={kpis.mejor} />
      </div>
    </>
  );
}
