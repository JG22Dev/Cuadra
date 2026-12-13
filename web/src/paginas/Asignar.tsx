import { useEffect, useMemo, useState, type ChangeEvent } from "react";
import { localidades, nombreDe, perfiles, useDatos } from "../lib/api";
import { mensajeError, supabase } from "../lib/supabase";
import {
  ERROR_FORMATO,
  NOMBRE_FORMATO,
  TIPOS_ACEPTADOS,
  leerArchivo,
} from "../lib/listados";
import {
  claveDireccion,
  choferesDelListado,
  fechaCorta,
  fechasDelListado,
  filaACarga,
  type Carga,
  type Distancia,
  type FilaLogistica,
} from "../shared";
import { AsignarFotos } from "./AsignarFotos";
import { Estado_, PDistancia } from "../ui/comun";

interface Fila {
  clave: string; // código del envío (o dirección si no tiene)
  fila: FilaLogistica;
  existente: Carga | null; // si ya estaba cargado en Cuadra
}

/** Trae las cargas que ya existen con esos códigos (de a 200 para no pasarse del largo de la consulta). */
async function cargasPorCodigo(codigos: string[]): Promise<Carga[]> {
  const res: Carga[] = [];
  for (let i = 0; i < codigos.length; i += 200) {
    const { data, error } = await supabase
      .from("cargas")
      .select("*")
      .in("codigo", codigos.slice(i, i + 200));
    if (error) throw error;
    res.push(...(data as Carga[]));
  }
  return res;
}

export function Asignar() {
  const equipo = useDatos(perfiles, []);
  const zonas = useDatos(localidades, []);
  const repartidores = (equipo.datos ?? []).filter((p) => p.activo);
  const porId = new Map((equipo.datos ?? []).map((p) => [p.id, p]));

  const [modo, setModo] = useState<"fotos" | "listado">("fotos");
  const [nFotos, setNFotos] = useState<number | null>(null);
  const [nombreArchivo, setNombreArchivo] = useState("");
  const [listado, setListado] = useState<FilaLogistica[]>([]);
  const [chofer, setChofer] = useState("");
  const [fecha, setFecha] = useState("");
  const [existentes, setExistentes] = useState<Map<string, Carga>>(new Map());
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [destinoMasivo, setDestinoMasivo] = useState("");
  const [verCancelados, setVerCancelados] = useState(false);
  const [pestana, setPestana] = useState<"sin" | "asignados" | "todos">("sin");
  const [deQuien, setDeQuien] = useState(""); // filtro de la pestaña Asignados
  const [zona, setZona] = useState(""); // filtro por partido / localidad
  const [buscar, setBuscar] = useState("");
  const [distancias, setDistancias] = useState<Record<string, Distancia>>({}); // corto/largo elegido a mano (fuera de zona)
  const [saliendo, setSaliendo] = useState<Set<string>>(new Set()); // filas que se van con animación
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [error, setError] = useState("");

  const todas: Fila[] = useMemo(
    () =>
      listado
        .filter(
          (f) =>
            (!chofer || f.chofer === chofer) &&
            (!fecha || f.fecha === fecha) &&
            (verCancelados || f.estadoNormal !== "cancelado"),
        )
        .map((f) => {
          const clave =
            f.idExterno || f.idInterno || `${f.direccion}|${f.localidad}`;
          return {
            clave,
            fila: f,
            existente:
              existentes.get(f.idExterno) ??
              existentes.get(f.idInterno) ??
              null,
          };
        }),
    [listado, chofer, fecha, verCancelados, existentes],
  );
  const zonaDe = (x: Fila) => filaACarga(x.fila, zonas.datos ?? []);
  const textoZona = (x: Fila) => {
    const z = zonaDe(x);
    return z.partido || z.localidad || "Sin localidad";
  };

  const sinAsignar = todas.filter((x) => !x.existente);
  const asignados = todas.filter((x) => x.existente);
  const filas = (
    pestana === "sin" ? sinAsignar : pestana === "asignados" ? asignados : todas
  ).filter((x) => {
    if (
      pestana === "asignados" &&
      deQuien &&
      x.existente?.repartidor_id !== deQuien
    )
      return false;
    if (zona && textoZona(x) !== zona) return false;
    if (buscar) {
      const b = claveDireccion(buscar);
      const t = claveDireccion(
        `${x.fila.direccion} ${x.fila.localidad} ${x.fila.cliente} ${x.fila.idExterno} ${x.fila.idInterno}`,
      );
      if (!t.includes(b)) return false;
    }
    return true;
  });
  const zonasDelListado = [...new Set(todas.map(textoZona))].sort();
  const porRepartidor = repartidores
    .map((p) => ({
      p,
      n: asignados.filter((x) => x.existente?.repartidor_id === p.id).length,
    }))
    .filter((x) => x.n > 0);

  async function refrescar() {
    const codigos = [
      ...new Set(
        listado.flatMap((f) => [f.idExterno, f.idInterno]).filter(Boolean),
      ),
    ];
    if (codigos.length === 0) return;
    const cs = await cargasPorCodigo(codigos);
    setExistentes(
      new Map(cs.filter((c) => c.codigo).map((c) => [c.codigo as string, c])),
    );
  }

  // Al cargar el archivo, busca cuáles ya están en Cuadra y a quién están asignados.
  useEffect(() => {
    refrescar().catch((e) => setError(mensajeError(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listado]);

  function leer(l: FilaLogistica[], nombre: string) {
    setError("");
    setMensaje("");
    setListado(l);
    setNombreArchivo(`${nombre} · ${l.length} envíos`);
    setMarcadas(new Set());
    setDistancias({});
    setPestana("sin");
    // Por defecto: el chofer con más envíos (normalmente tu cuenta) y la fecha más nueva.
    const conteo = new Map<string, number>();
    for (const f of l)
      if (f.chofer) conteo.set(f.chofer, (conteo.get(f.chofer) ?? 0) + 1);
    setChofer([...conteo.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "");
    setFecha(fechasDelListado(l)[0] ?? "");
  }

  async function subir(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const r = await leerArchivo(f);
      if (!r.formato) setError(ERROR_FORMATO);
      else leer(r.filas, `${f.name} (${NOMBRE_FORMATO[r.formato]})`);
    } catch (err) {
      setError(`No pude leer el archivo: ${mensajeError(err)}`);
    } finally {
      e.target.value = "";
    }
  }

  // Envíos que un repartidor cargó solo con el QR (sin dirección): el listado tiene la dirección.
  const sinDireccion = useMemo(
    () =>
      listado
        .map((f) => ({
          f,
          c: existentes.get(f.idExterno) ?? existentes.get(f.idInterno),
        }))
        .filter((x): x is { f: FilaLogistica; c: Carga } =>
          Boolean(x.c && !x.c.direccion?.trim()),
        ),
    [listado, existentes],
  );

  async function completarDirecciones() {
    setGuardando(true);
    setError("");
    try {
      for (const { f, c } of sinDireccion) {
        const d = filaACarga(f, zonas.datos ?? []);
        const cambios: Partial<Carga> = {
          direccion: d.direccion,
          localidad: d.localidad,
          partido: d.partido,
        };
        if (!c.distancia_cambiada) cambios.distancia = d.distancia; // si el repartidor la cambió a mano, se respeta
        const { error: e } = await supabase
          .from("cargas")
          .update(cambios)
          .eq("id", c.id);
        if (e) throw e;
      }
      setMensaje(
        `Listo: se completaron ${sinDireccion.length} direcciones con el listado.`,
      );
      await refrescar();
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setGuardando(false);
    }
  }

  /** Asigna (o reasigna) al toque: las filas se van de "Sin asignar" con una animación. */
  async function asignar(xs: Fila[], repartidorId: string) {
    if (!repartidorId || xs.length === 0) return;
    setGuardando(true);
    setError("");
    try {
      const nuevas = xs.filter((x) => !x.existente);
      const reasignar = xs.filter(
        (x) => x.existente && x.existente.repartidor_id !== repartidorId,
      );
      for (const x of reasignar) {
        const { error: e } = await supabase
          .from("cargas")
          .update({ repartidor_id: repartidorId })
          .eq("id", x.existente!.id);
        if (e) throw e;
      }
      const filasNuevas = nuevas.map((x) => {
        const d = filaACarga(x.fila, zonas.datos ?? []);
        const elegida = distancias[x.clave];
        return {
          client_id: crypto.randomUUID(),
          repartidor_id: repartidorId,
          ...d,
          ...(elegida ? { distancia: elegida, distancia_cambiada: true } : {}),
        };
      });
      for (let i = 0; i < filasNuevas.length; i += 200) {
        const { error: e } = await supabase
          .from("cargas")
          .insert(filasNuevas.slice(i, i + 200));
        if (e) throw e;
      }
      if (pestana === "sin") {
        setSaliendo(new Set(xs.map((x) => x.clave)));
        await new Promise((r) => setTimeout(r, 350));
      }
      await refrescar();
      setSaliendo(new Set());
      setMarcadas(new Set());
      const n = nuevas.length + reasignar.length;
      setMensaje(
        `✓ ${n} ${n === 1 ? "envío asignado" : "envíos asignados"} a ${nombreDe(porId.get(repartidorId))}.`,
      );
    } catch (e) {
      setError(mensajeError(e));
      setSaliendo(new Set());
    } finally {
      setGuardando(false);
    }
  }

  /** Saca la asignación: borra el envío de Cuadra si todavía no lo entregó. */
  async function quitar(x: Fila) {
    if (!x.existente) return;
    if (x.existente.estado !== "pendiente") {
      alert(
        "Este envío ya lo marcó el repartidor (entregado, ausente…). No se puede quitar; reasignalo si hace falta.",
      );
      return;
    }
    if (
      !confirm(
        `¿Quitarle "${x.fila.direccion}" a ${nombreDe(porId.get(x.existente.repartidor_id))}? Vuelve a "Sin asignar".`,
      )
    )
      return;
    const { error: e } = await supabase
      .from("cargas")
      .delete()
      .eq("id", x.existente.id);
    if (e) return setError(mensajeError(e));
    await refrescar();
  }

  const todasMarcadas =
    filas.length > 0 && filas.every((x) => marcadas.has(x.clave));
  const marcadasVisibles = filas.filter((x) => marcadas.has(x.clave));

  return (
    <>
      <div>
        <h1>Asignar envíos</h1>
        <p className="sub">
          Repartí los envíos entre tu equipo: desde las fotos que cargaste con
          el celular (Anotar → «¿Para quién son?» → Sin asignar) o desde un
          listado de Cardinal. Elegís el repartidor y el envío se asigna al
          toque: a cada uno le aparece en la app, en «Me faltan entregar».
        </p>
      </div>
      <Estado_
        cargando={equipo.cargando || zonas.cargando}
        error={error || equipo.error || zonas.error}
      />

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button
          className={modo === "fotos" ? "boton primario" : "boton borde"}
          onClick={() => setModo("fotos")}
        >
          📷 Desde fotos{nFotos !== null ? ` (${nFotos} sin asignar)` : ""}
        </button>
        <button
          className={modo === "listado" ? "boton primario" : "boton borde"}
          onClick={() => setModo("listado")}
        >
          📄 Desde un listado de Cardinal
        </button>
      </div>

      {modo === "fotos" && (
        <AsignarFotos
          repartidores={repartidores}
          porId={porId}
          alCambiar={setNFotos}
        />
      )}

      {modo === "listado" && (
        <>
          <div
            className="tarjeta"
            style={{
              border: "2px dashed #b9c0cb",
              padding: 18,
              display: "flex",
              gap: 16,
              flexWrap: "wrap",
              alignItems: "center",
            }}
          >
            <div style={{ flex: "1 1 300px" }}>
              <div style={{ fontWeight: 600 }}>
                {nombreArchivo ||
                  "Subí el listado de la logística (CSV, Excel o PDF de ruta)"}
              </div>
              <div style={{ fontSize: 13, color: "var(--gris)" }}>
                El mismo archivo que exportás de Cardinal.
              </div>
            </div>
            <label
              className="boton primario"
              style={{ display: "inline-flex", alignItems: "center" }}
            >
              {nombreArchivo ? "Cambiar archivo" : "Elegir archivo"}
              <input
                type="file"
                accept={TIPOS_ACEPTADOS}
                onChange={subir}
                style={{ display: "none" }}
              />
            </label>
          </div>

          {listado.length > 0 && (
            <>
              <div className="tarjeta filtros">
                <label
                  className="etiqueta"
                  style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
                >
                  Chofer
                  <select
                    className="campo"
                    value={chofer}
                    onChange={(e) => setChofer(e.target.value)}
                  >
                    <option value="">Todos</option>
                    {choferesDelListado(listado).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <label
                  className="etiqueta"
                  style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
                >
                  Fecha
                  <select
                    className="campo"
                    value={fecha}
                    onChange={(e) => setFecha(e.target.value)}
                  >
                    <option value="">Todas</option>
                    {fechasDelListado(listado).map((f) => (
                      <option key={f} value={f}>
                        {fechaCorta(f)}
                      </option>
                    ))}
                  </select>
                </label>
                <select
                  className="campo"
                  aria-label="Zona"
                  value={zona}
                  onChange={(e) => setZona(e.target.value)}
                >
                  <option value="">Todas las zonas</option>
                  {zonasDelListado.map((z) => (
                    <option key={z} value={z}>
                      {z}
                    </option>
                  ))}
                </select>
                <input
                  className="campo"
                  placeholder="Buscar dirección, cliente o código…"
                  value={buscar}
                  onChange={(e) => setBuscar(e.target.value)}
                  style={{ flex: "1 1 200px" }}
                />
                <label
                  style={{
                    display: "flex",
                    gap: 8,
                    alignItems: "center",
                    fontSize: 14,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={verCancelados}
                    onChange={(e) => setVerCancelados(e.target.checked)}
                  />
                  Ver cancelados
                </label>
              </div>

              {/* Pestañas + cuántos tiene cada uno */}
              <div
                style={{
                  display: "flex",
                  gap: 8,
                  flexWrap: "wrap",
                  alignItems: "center",
                }}
              >
                {(
                  [
                    ["sin", `Sin asignar (${sinAsignar.length})`],
                    ["asignados", `Asignados (${asignados.length})`],
                    ["todos", `Todos (${todas.length})`],
                  ] as const
                ).map(([k, t]) => (
                  <button
                    key={k}
                    className={pestana === k ? "boton primario" : "boton borde"}
                    onClick={() => {
                      setPestana(k);
                      setMarcadas(new Set());
                      if (k !== "asignados") setDeQuien("");
                    }}
                  >
                    {t}
                  </button>
                ))}
                <span style={{ flex: 1 }} />
                {porRepartidor.map(({ p, n }) => (
                  <button
                    key={p.id}
                    className="boton borde chico"
                    style={
                      deQuien === p.id
                        ? {
                            borderColor: "var(--azul)",
                            color: "var(--azul)",
                            fontWeight: 700,
                          }
                        : undefined
                    }
                    onClick={() => {
                      setPestana("asignados");
                      setDeQuien(deQuien === p.id ? "" : p.id);
                    }}
                    title="Ver los que tiene asignados"
                  >
                    {nombreDe(p)} · {n}
                  </button>
                ))}
              </div>

              {mensaje && (
                <div
                  style={{
                    color: "var(--verde)",
                    fontSize: 14,
                    fontWeight: 600,
                  }}
                >
                  {mensaje}
                </div>
              )}

              {sinDireccion.length > 0 && (
                <div
                  className="tarjeta filtros"
                  style={{ borderLeft: "4px solid var(--ambar)" }}
                >
                  <span style={{ flex: "1 1 300px", fontSize: 14 }}>
                    <b>{sinDireccion.length}</b>{" "}
                    {sinDireccion.length === 1
                      ? "envío fue cargado"
                      : "envíos fueron cargados"}{" "}
                    solo con el QR, sin dirección. Este listado tiene la
                    dirección y la zona: ¿las completo?
                  </span>
                  <button
                    className="boton primario"
                    disabled={guardando}
                    onClick={completarDirecciones}
                  >
                    Completar {sinDireccion.length}{" "}
                    {sinDireccion.length === 1 ? "dirección" : "direcciones"}
                  </button>
                </div>
              )}

              {/* Barra para asignar varios de una */}
              <div
                className="tarjeta filtros"
                style={{ position: "sticky", top: 0, zIndex: 5 }}
              >
                <button
                  className="boton borde chico"
                  onClick={() =>
                    setMarcadas(
                      todasMarcadas
                        ? new Set()
                        : new Set(filas.map((x) => x.clave)),
                    )
                  }
                >
                  {todasMarcadas
                    ? "Desmarcar todos"
                    : `Marcar los ${filas.length} que se ven`}
                </button>
                <span style={{ fontWeight: 600 }}>
                  {marcadasVisibles.length} marcados
                </span>
                <select
                  className="campo"
                  aria-label="Repartidor para los marcados"
                  value={destinoMasivo}
                  onChange={(e) => setDestinoMasivo(e.target.value)}
                >
                  <option value="">Asignar a…</option>
                  {repartidores.map((p) => (
                    <option key={p.id} value={p.id}>
                      {nombreDe(p)}
                    </option>
                  ))}
                </select>
                <button
                  className="boton primario"
                  disabled={
                    !destinoMasivo || marcadasVisibles.length === 0 || guardando
                  }
                  onClick={() => asignar(marcadasVisibles, destinoMasivo)}
                >
                  {guardando ? "Asignando…" : "Asignar marcados"}
                </button>
              </div>

              <section className="tarjeta tabla">
                <table style={{ minWidth: 860 }}>
                  <thead>
                    <tr>
                      <th style={{ width: 36 }}></th>
                      <th>Dirección</th>
                      <th>Zona</th>
                      <th>Distancia</th>
                      <th>Estado logística</th>
                      <th>Repartidor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filas.map((x) => {
                      const z = zonaDe(x);
                      const fuera = !z.partido;
                      const elegida = distancias[x.clave];
                      return (
                        <tr
                          key={x.clave}
                          className={
                            saliendo.has(x.clave) ? "fila-saliendo" : undefined
                          }
                        >
                          <td>
                            <input
                              type="checkbox"
                              aria-label={`Marcar ${x.fila.direccion}`}
                              checked={marcadas.has(x.clave)}
                              onChange={() =>
                                setMarcadas((m) => {
                                  const n = new Set(m);
                                  if (n.has(x.clave)) n.delete(x.clave);
                                  else n.add(x.clave);
                                  return n;
                                })
                              }
                            />
                          </td>
                          <td>
                            {x.fila.direccion}
                            <div style={{ fontSize: 12, color: "var(--gris)" }}>
                              {fechaCorta(x.fila.fecha)} · {x.fila.cliente} ·{" "}
                              {x.fila.idExterno || x.fila.idInterno}
                            </div>
                          </td>
                          <td>
                            {z.localidad}
                            {z.partido ? (
                              <div
                                style={{ fontSize: 12, color: "var(--gris)" }}
                              >
                                {z.partido}
                              </div>
                            ) : null}
                          </td>
                          <td>
                            {fuera && !x.existente ? (
                              <span
                                style={{
                                  display: "inline-flex",
                                  gap: 4,
                                  alignItems: "center",
                                }}
                                title="Esta localidad no está en tus zonas: elegí corto o largo"
                              >
                                {(["corto", "largo"] as Distancia[]).map(
                                  (d) => (
                                    <button
                                      key={d}
                                      className={
                                        elegida === d
                                          ? "boton primario chico"
                                          : "boton borde chico"
                                      }
                                      onClick={() =>
                                        setDistancias((m) => ({
                                          ...m,
                                          [x.clave]: d,
                                        }))
                                      }
                                    >
                                      {d === "corto" ? "Corto" : "Largo"}
                                    </button>
                                  ),
                                )}
                              </span>
                            ) : (
                              <PDistancia
                                d={x.existente?.distancia ?? z.distancia}
                              />
                            )}
                          </td>
                          <td>{x.fila.estado || "—"}</td>
                          <td>
                            <select
                              className="campo"
                              style={{ minHeight: 34 }}
                              aria-label="Repartidor"
                              value={x.existente?.repartidor_id ?? ""}
                              disabled={guardando}
                              onChange={(e) => asignar([x], e.target.value)}
                            >
                              <option value="">
                                {x.existente ? "—" : "Asignar a…"}
                              </option>
                              {repartidores.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {nombreDe(p)}
                                </option>
                              ))}
                            </select>
                            {x.existente && (
                              <div
                                style={{
                                  fontSize: 12,
                                  display: "flex",
                                  gap: 8,
                                }}
                              >
                                <span style={{ color: "var(--verde)" }}>
                                  {x.existente.estado === "pendiente"
                                    ? "asignado"
                                    : x.existente.estado}
                                </span>
                                {x.existente.estado === "pendiente" && (
                                  <button
                                    className="enlace"
                                    style={{ fontSize: 12 }}
                                    onClick={() => quitar(x)}
                                  >
                                    quitar
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {filas.length === 0 && (
                      <tr>
                        <td colSpan={6} className="vacio">
                          {pestana === "sin" && sinAsignar.length === 0
                            ? "🎉 No queda ninguno sin asignar"
                            : "No hay envíos con estos filtros"}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </section>
            </>
          )}
        </>
      )}
    </>
  );
}
