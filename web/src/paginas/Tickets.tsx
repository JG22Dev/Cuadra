// Historial de tickets: volver a imprimir o borrar.
import { useEffect, useState } from 'react';
import { nombreDe } from '../lib/api';
import { mensajeError, supabase } from '../lib/supabase';
import { abrirTicket, listarTickets, type Ticket } from '../lib/ticket';
import { ETIQUETA_ZONA, ZONAS, fechaCorta, type Carga, type Perfil } from '../shared';

export function Tickets({ porId }: { porId: Map<string, Perfil> }) {
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [deQuien, setDeQuien] = useState('');
  const [error, setError] = useState('');

  async function cargar() {
    try {
      setTickets(await listarTickets());
    } catch (e) {
      const t = mensajeError(e);
      setError(/tickets/.test(t) ? 'Falta correr la migración 009 en Supabase (SQL Editor) para guardar el historial de tickets.' : t);
      setTickets([]);
    }
  }
  useEffect(() => {
    cargar();
  }, []);

  async function reimprimir(t: Ticket) {
    const ventana = window.open('', '_blank');
    const { data, error: e } = await supabase.from('cargas').select('*').in('id', t.envios);
    if (e) {
      ventana?.close();
      return setError(mensajeError(e));
    }
    abrirTicket({ numero: t.id, repartidor: nombreDe(porId.get(t.repartidor_id)), cargas: data as Carga[], nota: t.nota ?? '' }, ventana);
  }

  async function borrar(t: Ticket) {
    if (!confirm(`¿Borrar el ticket ${String(t.id).padStart(4, '0')}? Los envíos no se tocan.`)) return;
    const { error: e } = await supabase.from('tickets').delete().eq('id', t.id);
    if (e) return setError(mensajeError(e));
    cargar();
  }

  if (tickets === null) return <div className="tarjeta relleno">Cargando tickets…</div>;
  const lista = tickets.filter((t) => !deQuien || t.repartidor_id === deQuien);
  const repartidores = [...new Set(tickets.map((t) => t.repartidor_id))];

  return (
    <section className="tarjeta relleno" style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0, flex: 1 }}>Historial de tickets</h2>
        <select className="campo" aria-label="Repartidor" value={deQuien} onChange={(e) => setDeQuien(e.target.value)}>
          <option value="">Todos</option>
          {repartidores.map((id) => (
            <option key={id} value={id}>
              {nombreDe(porId.get(id))}
            </option>
          ))}
        </select>
      </div>
      {error && <div style={{ color: 'var(--rojo, #b3261e)' }}>{error}</div>}
      {!error && lista.length === 0 && <div className="vacio">Todavía no hay tickets. Se crean al tocar «Asignar e imprimir ticket».</div>}
      {lista.map((t) => (
        <div
          key={t.id}
          style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', padding: '10px 0', borderTop: '1px solid var(--borde-suave)' }}
        >
          <div style={{ flex: '1 1 240px' }}>
            <b>{nombreDe(porId.get(t.repartidor_id))}</b>
            <div style={{ fontSize: 13, color: 'var(--gris)' }}>
              Ticket {String(t.id).padStart(4, '0')} · {fechaCorta(t.fecha)} · {t.cantidades.total} envíos (
              {ZONAS.map((z) => `${ETIQUETA_ZONA[z]} ${t.cantidades[z] ?? 0}`).join(' · ')})
            </div>
          </div>
          <button className="boton borde chico" onClick={() => reimprimir(t)}>
            🖨 Imprimir
          </button>
          <button className="enlace" style={{ fontSize: 13, color: 'var(--rojo, #b3261e)' }} onClick={() => borrar(t)}>
            borrar
          </button>
        </div>
      ))}
    </section>
  );
}
