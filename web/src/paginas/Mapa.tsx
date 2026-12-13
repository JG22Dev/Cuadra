import { useEffect, useMemo, useRef, useState } from 'react';
import { CircleMarker, MapContainer, Popup, TileLayer } from 'react-leaflet';
import { cargasEntre, nombreDe, perfiles, useDatos } from '../lib/api';
import { supabase } from '../lib/supabase';
import { ETIQUETA_ESTADO, ETIQUETA_TIPO, ETIQUETA_ZONA, ZONAS, fechaLarga, hoy, hora, resumir, type Carga } from '../shared';
import { Estado_ } from '../ui/comun';

const COLORES = ['#1F4FD1', '#0E7C7B', '#7A3FD1', '#C2410C', '#B8860B', '#BE185D', '#3A4250'];
const CENTRO: [number, number] = [-34.73, -58.33]; // zona sur del conurbano

type Punto = [number, number];

// Lo ya buscado queda guardado en este navegador: la misma dirección no se vuelve a buscar.
function deMemoria(q: string): Punto | null | undefined {
  try {
    const v = localStorage.getItem('geo:' + q);
    return v === null ? undefined : (JSON.parse(v) as Punto | null);
  } catch {
    return undefined;
  }
}
function aMemoria(q: string, p: Punto | null) {
  try {
    localStorage.setItem('geo:' + q, JSON.stringify(p));
  } catch {
    /* sin espacio: no pasa nada */
  }
}

async function buscar(q: string): Promise<Punto | null> {
  const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=ar&q=${encodeURIComponent(q)}`, {
    headers: { 'Accept-Language': 'es' },
  });
  const j = (await r.json()) as { lat: string; lon: string }[];
  return j[0] ? [Number(j[0].lat), Number(j[0].lon)] : null;
}

const consultaDe = (c: Carga) => [c.direccion, c.localidad, c.partido, 'Buenos Aires', 'Argentina'].filter(Boolean).join(', ');
const consultaLocalidad = (c: Carga) => [c.localidad, c.partido, 'Buenos Aires', 'Argentina'].filter(Boolean).join(', ');

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function Mapa() {
  const [fecha, setFecha] = useState(hoy());
  const equipo = useDatos(perfiles, []);
  const { datos, error, cargando } = useDatos(() => cargasEntre(fecha, fecha), [fecha]);
  const [ocultos, setOcultos] = useState<Set<string>>(new Set());
  const [verNoEntregados, setVerNoEntregados] = useState(true);
  const [ubicando, setUbicando] = useState<{ hechas: number; total: number } | null>(null);
  // Puntos que se van encontrando mientras se ubica (se muestran al toque, sin esperar al final).
  const [nuevos, setNuevos] = useState<Map<string, Punto>>(new Map());
  const corriendo = useRef(false);

  const cargas = useMemo(() => datos ?? [], [datos]);
  const idsDelDia = useMemo(() => [...new Set(cargas.map((c) => c.repartidor_id))], [cargas]);
  const color = (id: string) => COLORES[Math.max(0, idsDelDia.indexOf(id)) % COLORES.length];
  const porId = new Map((equipo.datos ?? []).map((p) => [p.id, p]));
  const visibles = cargas.filter((c) => !ocultos.has(c.repartidor_id) && (verNoEntregados || c.estado === 'entregado'));
  const conPunto = visibles.map((c) => {
    const p = nuevos.get(c.id);
    return p ? { ...c, lat: p[0], lng: p[1] } : c;
  });
  const conUbicacion = conPunto.filter((c) => c.lat != null && c.lng != null);
  const sinUbicacion = cargas.filter((c) => c.lat == null && (c.direccion || c.localidad) && !nuevos.has(c.id));
  const r = resumir(visibles);

  /**
   * Ubica en el mapa los envíos que todavía no tienen coordenadas, solo:
   * 1) si otra carga ya tiene la misma dirección ubicada, usa esa;
   * 2) si esta dirección ya se buscó antes en este navegador, la reutiliza;
   * 3) si no, la busca en OpenStreetMap (gratis, pero de a una por segundo);
   * 4) si no la encuentra, la pone en el centro de la localidad (aproximada).
   * Cada punto se guarda en la base, así la próxima vez aparece al instante.
   */
  async function ubicar(lista: Carga[]) {
    if (corriendo.current || lista.length === 0) return;
    corriendo.current = true;
    const conocidas = new Map<string, Punto>();
    for (const c of cargas) if (c.lat != null && c.lng != null) conocidas.set(consultaDe(c).toLowerCase(), [c.lat, c.lng]);
    setUbicando({ hechas: 0, total: lista.length });
    for (const [i, c] of lista.entries()) {
      const q = consultaDe(c);
      let punto: Punto | null | undefined = conocidas.get(q.toLowerCase()) ?? deMemoria(q);
      let buscoInternet = false;
      try {
        if (punto === undefined) {
          punto = c.direccion ? await buscar(q) : null;
          aMemoria(q, punto);
          buscoInternet = true;
        }
        if (!punto) {
          const ql = consultaLocalidad(c);
          punto = deMemoria(ql);
          if (punto === undefined) {
            if (buscoInternet) await esperar(1100);
            punto = await buscar(ql);
            aMemoria(ql, punto);
            buscoInternet = true;
          }
        }
        if (punto) {
          conocidas.set(q.toLowerCase(), punto);
          const p = punto;
          setNuevos((m) => new Map(m).set(c.id, p));
          await supabase.from('cargas').update({ lat: p[0], lng: p[1] }).eq('id', c.id);
        }
      } catch {
        // si falla una, seguimos con las demás
      }
      setUbicando({ hechas: i + 1, total: lista.length });
      if (buscoInternet) await esperar(1100); // regla de uso de OpenStreetMap: 1 por segundo
    }
    setUbicando(null);
    corriendo.current = false;
  }

  // Apenas cargan los envíos del día, se ubican solos (no hace falta tocar nada).
  useEffect(() => {
    setNuevos(new Map());
  }, [fecha]);
  useEffect(() => {
    if (datos && sinUbicacion.length > 0) ubicar(sinUbicacion);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datos]);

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
            {ZONAS.filter((z) => r.zonas[z]).map((z) => (
              <span key={z} className={`pildora p-${z}`}>
                {ETIQUETA_ZONA[z]} {r.zonas[z]}
              </span>
            ))}
          </div>
          {(ubicando || sinUbicacion.length > 0) && (
            <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ fontSize: 13 }}>
                {ubicando ? `Ubicando en el mapa: ${ubicando.hechas} de ${ubicando.total}…` : `${sinUbicacion.length} sin ubicar`}
              </div>
              {ubicando && (
                <div style={{ height: 6, background: 'var(--borde-suave)', borderRadius: 3 }}>
                  <div
                    style={{
                      height: 6,
                      borderRadius: 3,
                      background: 'var(--azul)',
                      width: `${(100 * ubicando.hechas) / Math.max(1, ubicando.total)}%`,
                    }}
                  />
                </div>
              )}
              {!ubicando && (
                <button className="boton borde" onClick={() => ubicar(sinUbicacion)}>
                  Reintentar
                </button>
              )}
              <span style={{ fontSize: 12, color: 'var(--gris)' }}>
                Se ubican solas. Las direcciones nuevas tardan 1 segundo cada una (es el límite del mapa gratis); después quedan guardadas y aparecen
                al instante.
              </span>
            </div>
          )}
        </aside>

        <div className="principal tarjeta" style={{ overflow: 'hidden', minHeight: 560 }}>
          <MapContainer center={CENTRO} zoom={12} style={{ height: 600, width: '100%' }} scrollWheelZoom>
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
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
                    {ETIQUETA_TIPO[c.tipo]} · {ETIQUETA_ZONA[c.distancia]} · {ETIQUETA_ESTADO[c.estado]}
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
