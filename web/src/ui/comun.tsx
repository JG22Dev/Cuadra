import type { ReactNode } from 'react';
import { ETIQUETA_ESTADO, ETIQUETA_ZONA, moverPeriodo, textoPeriodo, type Distancia, type Estado, type Periodo } from '../shared';

export function PDistancia({ d }: { d: Distancia }) {
  return <span className={`pildora p-${d}`}>{ETIQUETA_ZONA[d] ?? d}</span>;
}

export function PEstado({ e }: { e: Estado }) {
  return <span className={`pildora p-${e}`}>{ETIQUETA_ESTADO[e]}</span>;
}

export function Kpi({ t, v, tipo, nota }: { t: string; v: ReactNode; tipo?: 'oscuro' | 'verde' | 'ambar' | 'rojo'; nota?: string }) {
  return (
    <div className={`kpi ${tipo ?? ''}`}>
      <div className="t">{t}</div>
      <div className="v">{v}</div>
      {nota && <div style={{ fontSize: 12, opacity: 0.85 }}>{nota}</div>}
    </div>
  );
}

const NOMBRES: Record<Periodo, string> = { dia: 'Día', semana: 'Semana', mes: 'Mes' };

export function Periodos({
  periodo,
  fecha,
  onPeriodo,
  onFecha,
  periodos = ['dia', 'semana', 'mes'],
}: {
  periodo: Periodo;
  fecha: string;
  onPeriodo?: (p: Periodo) => void;
  onFecha: (f: string) => void;
  periodos?: Periodo[];
}) {
  return (
    <>
      {onPeriodo && periodos.length > 1 && (
        <div className="segmento" role="tablist">
          {periodos.map((p) => (
            <button key={p} role="tab" aria-selected={p === periodo} className={p === periodo ? 'activo' : ''} onClick={() => onPeriodo(p)}>
              {NOMBRES[p]}
            </button>
          ))}
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <button className="boton chico" aria-label="Anterior" onClick={() => onFecha(moverPeriodo(periodo, fecha, -1))}>
          ←
        </button>
        <input className="campo" type="date" aria-label="Fecha" value={fecha} onChange={(e) => e.target.value && onFecha(e.target.value)} />
        <button className="boton chico" aria-label="Siguiente" onClick={() => onFecha(moverPeriodo(periodo, fecha, 1))}>
          →
        </button>
        <span style={{ fontSize: 14, color: 'var(--gris)', marginLeft: 6 }}>{textoPeriodo(periodo, fecha)}</span>
      </div>
    </>
  );
}

export function Estado_({ cargando, error }: { cargando: boolean; error: string }) {
  if (error) return <div className="error">{error}</div>;
  if (cargando) return <div className="vacio">Cargando…</div>;
  return null;
}
