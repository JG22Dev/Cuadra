import { useMemo, useState, type ChangeEvent, type ReactNode } from 'react';
import { cargasEntre, nombreDe, perfiles, useDatos } from '../lib/api';
import { mensajeError, supabase } from '../lib/supabase';
import { NOMBRE_FORMATO, TIPOS_ACEPTADOS, leerArchivo } from '../lib/listados';
import {
  choferesDelListado,
  compararCierre,
  cruzarListado,
  extraerCodigos,
  fechaCorta,
  fechaLarga,
  fechasDelListado,
  hoy,
  type Carga,
  type Cruce,
  leerListado,
  type FilaLogistica,
} from '../shared';
import { Estado_, Kpi, PEstado } from '../ui/comun';

type Fuente = { tipo: 'listado'; filas: FilaLogistica[]; nombre: string } | { tipo: 'codigos'; codigos: string[]; nombre: string };

/** Convierte un Excel en texto con ; para que lo lea el mismo lector que el CSV. */
export function Cierre() {
  const [fecha, setFecha] = useState(hoy());
  const [fuente, setFuente] = useState<Fuente | null>(null);
  const [chofer, setChofer] = useState('');
  const [todasLasFechas, setTodasLasFechas] = useState(false);
  const [pegado, setPegado] = useState('');
  const [leyendo, setLeyendo] = useState(false);

  // Rango de fechas a comparar: el día elegido, o todas las fechas que trae el archivo.
  const fechasArchivo = fuente?.tipo === 'listado' ? fechasDelListado(fuente.filas) : [];
  const desde = todasLasFechas && fechasArchivo.length ? fechasArchivo[fechasArchivo.length - 1] : fecha;
  const hasta = todasLasFechas && fechasArchivo.length ? fechasArchivo[0] : fecha;

  const { datos, error, cargando, recargar } = useDatos(async () => {
    const [equipo, cargas, cierre] = await Promise.all([
      perfiles(),
      cargasEntre(desde, hasta),
      supabase.from('cierres').select('*').eq('fecha', fecha).maybeSingle(),
    ]);
    return { equipo, cargas, cierre: cierre.data as { cerrado_en: string; resumen: Record<string, number> } | null };
  }, [desde, hasta, fecha]);
  const porId = new Map((datos?.equipo ?? []).map((p) => [p.id, p]));

  const filasFiltradas = useMemo(() => {
    if (fuente?.tipo !== 'listado') return [];
    return fuente.filas.filter((f) => (todasLasFechas || f.fecha === fecha) && (!chofer || f.chofer === chofer));
  }, [fuente, fecha, chofer, todasLasFechas]);

  const cruce = useMemo(
    () => (fuente?.tipo === 'listado' && datos ? cruzarListado(filasFiltradas, datos.cargas) : null),
    [fuente, filasFiltradas, datos],
  );
  const simple = useMemo(() => (fuente?.tipo === 'codigos' && datos ? compararCierre(fuente.codigos, datos.cargas) : null), [fuente, datos]);

  function usarTexto(texto: string, nombre: string, leidas?: FilaLogistica[]) {
    const filas = leidas?.length ? leidas : (leerListado({ texto })?.filas ?? []);
    if (filas.length) {
      setFuente({ tipo: 'listado', filas, nombre });
      setChofer('');
      const fechas = fechasDelListado(filas);
      // Si el archivo no trae el día elegido, mostramos todas sus fechas.
      setTodasLasFechas(!fechas.includes(fecha));
    } else {
      const codigos = extraerCodigos(texto);
      if (codigos.length === 0) alert('No encontré códigos de envío ni el formato del listado de la logística.');
      setFuente({ tipo: 'codigos', codigos, nombre });
    }
  }

  async function subir(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setLeyendo(true);
    try {
      const r = await leerArchivo(f);
      usarTexto(r.texto, r.formato ? `${f.name} (${NOMBRE_FORMATO[r.formato]})` : f.name, r.filas);
    } catch (err) {
      alert(`No pude leer el archivo: ${mensajeError(err)}`);
    } finally {
      setLeyendo(false);
      e.target.value = '';
    }
  }

  async function cerrar() {
    if (!fuente) return;
    const { data: u } = await supabase.auth.getUser();
    const codigos = fuente.tipo === 'listado' ? filasFiltradas.map((f) => f.idExterno || f.idInterno).filter(Boolean) : fuente.codigos;
    const resumen = cruce
      ? {
          coinciden: cruce.coinciden.length,
          entregadoSinCargar: cruce.entregadoSinCargar.length,
          estadoDistinto: cruce.estadoDistinto.length,
          noEntregados: cruce.noEntregados.length,
          canceladosConCarga: cruce.canceladosConCarga.length,
          fueraDeLista: cruce.fueraDeLista.length,
          chofer: chofer || 'todos',
        }
      : simple
        ? {
            coinciden: simple.coinciden.length,
            faltanCargar: simple.faltanCargar.length,
            noEntregados: simple.noEntregados.length,
            fueraDeLista: simple.fueraDeLista.length,
          }
        : {};
    const { error: e } = await supabase.from('cierres').upsert({
      fecha,
      codigos_lista: codigos,
      resumen,
      cerrado_por: u.user?.id,
      cerrado_en: new Date().toISOString(),
    });
    if (e) return alert(mensajeError(e));
    alert('Día cerrado ✓');
    recargar();
  }

  const repartidor = (c: Carga | null) => (c ? nombreDe(porId.get(c.repartidor_id)) : '—');
  const dir = (c: Carga) => `${c.direccion}${c.localidad ? `, ${c.localidad}` : ''}`;

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Cierre del día · {fechaLarga(fecha)}</h1>
          <p className="sub">Compará lo que cargó el equipo contra el listado que exportás de la logística (Cardinal).</p>
        </div>
        <input className="campo" type="date" aria-label="Fecha" value={fecha} onChange={(e) => e.target.value && setFecha(e.target.value)} />
      </div>
      <Estado_ cargando={cargando && !datos} error={error} />

      {datos?.cierre && (
        <div className="aviso">
          Este día ya se cerró el {new Date(datos.cierre.cerrado_en).toLocaleString('es-AR')}. Podés subir otro listado para volver a compararlo.
        </div>
      )}

      <div
        className="tarjeta"
        style={{ border: '2px dashed #b9c0cb', padding: 18, display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}
      >
        <div style={{ flex: '1 1 300px' }}>
          <div style={{ fontWeight: 600 }}>
            {fuente
              ? `${fuente.nombre} · ${fuente.tipo === 'listado' ? `${fuente.filas.length} envíos` : `${fuente.codigos.length} códigos`}`
              : 'Subí el listado de la logística'}
          </div>
          <div style={{ fontSize: 13, color: 'var(--gris)' }}>
            El CSV que exportás de Cardinal (con internalID, externalID, chofer, address, status) o un Excel. También podés pegar códigos sueltos.
          </div>
        </div>
        <label className="boton" style={{ display: 'inline-flex', alignItems: 'center' }}>
          {leyendo ? 'Leyendo…' : 'Elegir archivo'}
          <input type="file" accept={TIPOS_ACEPTADOS} onChange={subir} style={{ display: 'none' }} />
        </label>
        <div style={{ display: 'flex', gap: 8, width: '100%' }}>
          <textarea
            className="campo"
            style={{ flex: 1, minHeight: 60, padding: 10 }}
            placeholder="…o pegá acá el listado o los códigos"
            aria-label="Pegar listado o códigos"
            value={pegado}
            onChange={(e) => setPegado(e.target.value)}
          />
          <button className="boton" onClick={() => usarTexto(pegado, 'Pegado')} disabled={!pegado.trim()}>
            Usar
          </button>
        </div>
      </div>

      {fuente?.tipo === 'listado' && (
        <div className="tarjeta filtros">
          <label className="etiqueta" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            Chofer en la logística
            <select className="campo" value={chofer} onChange={(e) => setChofer(e.target.value)}>
              <option value="">Todos</option>
              {choferesDelListado(fuente.filas).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}>
            <input type="checkbox" checked={todasLasFechas} onChange={(e) => setTodasLasFechas(e.target.checked)} />
            Todas las fechas del archivo ({fechasArchivo.length === 1 ? fechaCorta(fechasArchivo[0]) : `${fechasArchivo.length} días`})
          </label>
          <span style={{ fontSize: 13, color: 'var(--gris)' }}>Comparando {filasFiltradas.length} envíos del listado</span>
        </div>
      )}

      {cruce && (
        <>
          <div className="kpis">
            <Kpi t="Coinciden" v={cruce.coinciden.length} tipo="verde" nota="Entregados en los dos" />
            <Kpi t="Entregado sin cargar" v={cruce.entregadoSinCargar.length} tipo="ambar" nota="La logística lo da entregado, nadie lo cargó" />
            <Kpi t="Estado distinto" v={cruce.estadoDistinto.length} tipo="rojo" nota="Cargado entregado, en la logística no" />
            <Kpi t="No entregados" v={cruce.noEntregados.length} nota="Ausente o rechazado en Cuadra" />
            <Kpi t="Cancelados con carga" v={cruce.canceladosConCarga.length} tipo="rojo" nota="Cancelado en la logística" />
            <Kpi t="Fuera del listado" v={cruce.fueraDeLista.length} nota="Particulares o de otro chofer" />
          </div>

          <Seccion
            titulo="Entregado en la logística, sin cargar en Cuadra"
            filas={cruce.entregadoSinCargar}
            vacio=""
            render={(x) => [x.fila.idExterno || x.fila.idInterno, x.fila.direccionCompleta, x.fila.chofer || '—', x.fila.estado]}
            columnas={['Código', 'Dirección', 'Chofer (logística)', 'Estado logística']}
          />
          <Seccion
            titulo="Cargado como entregado, pero en la logística figura distinto"
            filas={cruce.estadoDistinto}
            vacio=""
            render={(x) => [x.fila.idExterno || x.fila.idInterno, dir(x.carga!), repartidor(x.carga), x.fila.estado]}
            columnas={['Código', 'Dirección', 'Repartidor', 'Estado logística']}
          />
          <Seccion
            titulo="Cancelados en la logística que alguien cargó"
            filas={cruce.canceladosConCarga}
            vacio=""
            render={(x) => [x.fila.idExterno || x.fila.idInterno, dir(x.carga!), repartidor(x.carga), <PEstado key="e" e={x.carga!.estado} />]}
            columnas={['Código', 'Dirección', 'Repartidor', 'En Cuadra']}
          />
          <Seccion
            titulo="No entregados según Cuadra"
            filas={cruce.noEntregados}
            vacio=""
            render={(x) => [
              x.fila.idExterno || x.fila.idInterno,
              dir(x.carga!),
              repartidor(x.carga),
              <PEstado key="e" e={x.carga!.estado} />,
              x.fila.estado,
            ]}
            columnas={['Código', 'Dirección', 'Repartidor', 'En Cuadra', 'Estado logística']}
          />
          <Seccion
            titulo="En curso o reprogramados en la logística (sin cargar)"
            filas={cruce.pendientesLogistica}
            vacio=""
            render={(x) => [x.fila.idExterno || x.fila.idInterno, x.fila.direccionCompleta, x.fila.chofer || '—', x.fila.estado]}
            columnas={['Código', 'Dirección', 'Chofer (logística)', 'Estado logística']}
          />
          {cruce.fueraDeLista.length > 0 && (
            <section className="tarjeta tabla">
              <h2>Cargados en Cuadra que no están en el listado ({cruce.fueraDeLista.length})</h2>
              <table style={{ minWidth: 640 }}>
                <thead>
                  <tr>
                    <th>Código</th>
                    <th>Dirección</th>
                    <th>Repartidor</th>
                    <th>Tipo</th>
                  </tr>
                </thead>
                <tbody>
                  {cruce.fueraDeLista.map((c) => (
                    <tr key={c.id}>
                      <td style={{ color: 'var(--gris)' }}>{c.codigo ?? '—'}</td>
                      <td>{dir(c)}</td>
                      <td>{repartidor(c)}</td>
                      <td>{c.tipo === 'particular' ? 'Particular' : 'Flex/Turbo'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
          {cruce.coinciden.length > 0 && (
            <details className="tarjeta relleno">
              <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Ver los {cruce.coinciden.length} que coinciden</summary>
              <ul style={{ margin: '10px 0 0', paddingLeft: 18, fontSize: 14 }}>
                {cruce.coinciden.map((x) => (
                  <li key={x.carga!.id}>
                    {x.fila.direccionCompleta} · {repartidor(x.carga)}{' '}
                    <span style={{ color: 'var(--gris)' }}>({x.por === 'codigo' ? 'por código' : 'por dirección'})</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}

      {simple && (
        <div className="kpis">
          <Kpi t="Coinciden" v={simple.coinciden.length} tipo="verde" />
          <Kpi t="Faltan cargar" v={simple.faltanCargar.length} tipo="ambar" />
          <Kpi t="No entregados" v={simple.noEntregados.length} tipo="rojo" />
          <Kpi t="Fuera de la lista" v={simple.fueraDeLista.length} />
        </div>
      )}

      {fuente && (
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button className="boton primario" onClick={cerrar}>
            Cerrar el día
          </button>
        </div>
      )}
    </>
  );
}

function Seccion({
  titulo,
  filas,
  columnas,
  render,
}: {
  titulo: string;
  filas: Cruce[];
  columnas: string[];
  vacio: string;
  render: (x: Cruce) => ReactNode[];
}) {
  if (filas.length === 0) return null;
  return (
    <section className="tarjeta tabla">
      <h2>
        {titulo} ({filas.length})
      </h2>
      <table style={{ minWidth: 640 }}>
        <thead>
          <tr>
            {columnas.map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((x, i) => (
            <tr key={i}>
              {render(x).map((v, j) => (
                <td key={j} style={j === 0 ? { color: 'var(--gris)' } : undefined}>
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
