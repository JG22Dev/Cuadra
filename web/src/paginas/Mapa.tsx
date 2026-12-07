import { useMemo, useState } from 'react';
import { CircleMarker, MapContainer, Popup, TileLayer } from 'react-leaflet';
import { cargasEntre, nombreDe, perfiles, useDatos } from '../lib/api';
import { supabase } from '../lib/supabase';
import { ETIQUETA_ESTADO, ETIQUETA_TIPO, fechaLarga, hoy, hora, resumir, type Carga } from '../shared';
import { Estado_ } from '../ui/comun';

const COLORES = ['#1F4FD1', '#0E7C7B', '#7A3FD1', '#C2410C', '#B8860B', '#BE185D', '#3A4250'];
const CENTRO: [number, number] = [-34.73, -58.33]; // zona sur del conurbano

/** Busca las coordenadas de una dirección con OpenStreetMap (gratis, de a una por segundo). */
async function geocodificar(c: Carga): Promise<[number, number] | null> {
  const q = [c.direccion, c.localidad, c.partido, 'Buenos Aires', 'Argentina'].filter(Boolean).join(', ');
  const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=ar&q=${encodeURIComponent(q)}`, {
    headers: { 'Accept-Language': 'es' },
  });
  const j = (await r.json()) as { lat: string; lon: string }[];
  return j[0] ? [Number(j[0].lat), Number(j[0].lon)] : null;
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function Mapa() {
  const [fecha, setFecha] = useState(hoy());
  const equipo = useDatos(perfiles, []);
  const { datos, error, cargando, recargar } = useDatos(() => cargasEntre(fecha, fecha), [fecha]);
  const [ocultos, setOcultos] = useState<Set<string>>(new Set());
  const [verNoEntregados, setVerNoEntregados] = useState(true);
  const [ubicando, setUbicando] = useState<{ hechas: number; total: number } | null>(null);

  const cargas = useMemo(() => datos ?? [], [datos]);
  const idsDelDia = useMemo(() => [...new Set(cargas.map((c) => c.repartidor_id))], [cargas]);
  const color = (id: string) => COLORES[Math.max(0, idsDelDia.indexOf(id)) % COLORES.length];
  const porId = new Map((equipo.datos ?? []).map((p) => [p.id, p]));
  const visibles = cargas.filter((c) => !ocultos.has(c.repartidor_id) && (verNoEntregados || c.estado === 'entregado'));
  const conUbicacion = visibles.filter((c) => c.lat != null && c.lng != null);
  const sinUbicacion = cargas.filter((c) => c.lat == null && c.direccion);
  const r = resumir(visibles);

  async function ubicar() {
    setUbicando({ hechas: 0, total: sinUbicacion.length });
    for (const [i, c] of sinUbicacion.entries()) {
      try {
        const punto = await geocodificar(c);
        if (punto) await supabase.from('cargas').update({ lat: punto[0], lng: punto[1] }).eq('id', c.id);
      } catch {
        // si falla una, seguimos con las demás
      }
      setUbicando({ hechas: i + 1, total: sinUbicacion.length });
      await esperar(1100); // regla de uso de OpenStreetMap: 1 por segundo
    }
    setUbicando(null);
    recargar();
  }

  function alternar(id: string) {
    setOcultos((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  return (
    <>
      <div className="encabezado">
        <h1>Mapa · {fechaLarga(fecha)}</h1>
        <input className="campo" type="date" aria-label="Fecha" value={fecha} onChange={(e) => e.target.value && setFecha(e.target.value)} />
      </div>
      <Estado_ cargando={cargando && !datos} error={error} />

      <div className="dos-columnas">
        <aside className="tarjeta lateral form" style={{ maxWidth: 320 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--gris)' }}>Repartidor</div>
          {idsDelDia.map((id) => (
            <label key={id} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 32 }}>
              <input type="checkbox" checked={!ocultos.has(id)} onChange={() => alternar(id)} />
              <span style={{ width: 14, height: 14, borderRadius: 7, background: color(id) }} />
              {nombreDe(porId.get(id))} · {cargas.filter((c) => c.repartidor_id === id).length}
            </label>
          ))}
          {idsDelDia.length === 0 && <div className="vacio">Sin cargas este día</div>}
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--gris)', marginTop: 8 }}>Estado</div>
          <label style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <input type="checkbox" checked={verNoEntregados} onChange={(e) => setVerNoEntregados(e.target.checked)} />
            Mostrar no entregados (punto con borde)
          </label>
          <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
            <span className="pildora p-corto">Corto {r.cortos}</span>
            <span className="pildora p-largo">Largo {r.largos}</span>
          </div>
          {sinUbicacion.length > 0 && (
            <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ fontSize: 13 }}>{sinUbicacion.length} sin ubicar en el mapa</div>
              <button className="boton borde" onClick={ubicar} disabled={Boolean(ubicando)}>
                {ubicando ? `Ubicando ${ubicando.hechas} de ${ubicando.total}…` : 'Ubicarlas'}
              </button>
              <span style={{ fontSize: 12, color: 'var(--gris)' }}>Se hace una vez por dirección y queda guardado.</span>
            </div>
          )}
        </aside>

        <div className="principal tarjeta" style={{ overflow: 'hidden', minHeight: 560 }}>
          <MapContainer center={CENTRO} zoom={12} style={{ height: 600, width: '100%' }} scrollWheelZoom>
            <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            {conUbicacion.map((c) => {
              const col = color(c.repartidor_id);
              const ok = c.estado === 'entregado';
              return (
                <CircleMarker
                  key={c.id}
                  center={[c.lat as number, c.lng as number]}
                  radius={8}
                  pathOptions={{ color: col, weight: ok ? 2 : 4, fillColor: ok ? col : '#fff', fillOpacity: 1 }}
                >
                  <Popup>
                    <b>{c.direccion}</b>
                    {c.localidad ? `, ${c.localidad}` : ''}
                    <br />
                    {nombreDe(porId.get(c.repartidor_id))} · {hora(c.creado_en)}
                    <br />
                    {ETIQUETA_TIPO[c.tipo]} · {c.distancia === 'corto' ? 'Corto' : 'Largo'} · {ETIQUETA_ESTADO[c.estado]}
                  </Popup>
                </CircleMarker>
              );
            })}
          </MapContainer>
        </div>
      </div>
    </>
  );
}
