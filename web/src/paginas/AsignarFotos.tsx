// Asignar envíos → Desde fotos.
// El admin carga todas las etiquetas con el celular ("¿Para quién son?" → Sin asignar)
// y acá las reparte. Si un repartidor ya había cargado ese mismo envío, se coteja en vez de duplicarlo.
import { useEffect, useMemo, useState } from "react";
import { cargasSinAsignar, nombreDe } from "../lib/api";
import { mensajeError, supabase } from "../lib/supabase";
import {
  cambiosParaCorregir,
  claveDireccion,
  compararCarga,
  fechaCorta,
  type Carga,
  type Diferencia,
  type Distancia,
  type Perfil,
  type Referencia,
} from "../shared";
import { PDistancia } from "../ui/comun";

interface Item {
  c: Carga;
  /** el mismo envío, cargado por un repartidor */
  otro: Carga | null;
  diferencias: Diferencia[];
}

const referenciaDe = (c: Carga): Referencia => ({
  direccion: c.direccion || undefined,
  localidad: c.partido ? c.localidad : undefined,
  partido: c.partido || undefined,
  distancia: c.partido || c.distancia_cambiada ? c.distancia : undefined,
  tipo: c.direccion ? c.tipo : undefined,
});

export function AsignarFotos({
  repartidores,
  porId,
  alCambiar,
}: {
  repartidores: Perfil[];
  porId: Map<string, Perfil>;
  alCambiar: (n: number) => void;
}) {
  const [cargas, setCargas] = useState<Carga[] | null>(null);
  const [otros, setOtros] = useState<Map<string, Carga>>(new Map());
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [destinoMasivo, setDestinoMasivo] = useState("");
  const [zona, setZona] = useState("");
  const [buscar, setBuscar] = useState("");
  const [saliendo, setSaliendo] = useState<Set<string>>(new Set());
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [error, setError] = useState("");

  async function cargar() {
    try {
      const cs = await cargasSinAsignar();
      const codigos = [
        ...new Set(cs.map((c) => c.codigo).filter(Boolean)),
      ] as string[];
      const m = new Map<string, Carga>();
      for (let i = 0; i < codigos.length; i += 200) {
        const { data, error: e } = await supabase
          .from("cargas")
          .select("*")
          .in("codigo", codigos.slice(i, i + 200))
          .eq("por_asignar", false);
        if (e) throw e;
        for (const c of data as Carga[]) if (c.codigo) m.set(c.codigo, c);
      }
      setOtros(m);
      setCargas(cs);
      alCambiar(cs.length);
    } catch (e) {
      const t = mensajeError(e);
      setError(
        /por_asignar/.test(t)
          ? "Falta correr la migración 007 en Supabase (SQL Editor) para usar las fotos sin asignar."
          : t,
      );
      setCargas([]);
    }
  }
  useEffect(() => {
    cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const items: Item[] = useMemo(
    () =>
      (cargas ?? []).map((c) => {
        const otro = (c.codigo && otros.get(c.codigo)) || null;
        return {
          c,
          otro,
          diferencias: otro
            ? compararCarga(otro, referenciaDe(c)).filter((d) => d.importante)
            : [],
        };
      }),
    [cargas, otros],
  );
  const zonaDe = (c: Carga) => c.partido || c.localidad || "Sin zona";
  const zonas = [...new Set(items.map((x) => zonaDe(x.c)))].sort();
  const visibles = items.filter((x) => {
    if (zona && zonaDe(x.c) !== zona) return false;
    if (
      buscar &&
      !claveDireccion(
        `${x.c.direccion} ${x.c.localidad} ${x.c.codigo ?? ""}`,
      ).includes(claveDireccion(buscar))
    )
      return false;
    return true;
  });
  const libres = visibles.filter((x) => !x.otro);
  const yaCargados = visibles.filter((x) => x.otro);
  const coinciden = yaCargados.filter((x) => x.diferencias.length === 0);
  const marcadasVisibles = libres.filter((x) => marcadas.has(x.c.id));
  const todasMarcadas =
    libres.length > 0 && libres.every((x) => marcadas.has(x.c.id));

  async function conAnimacion(
    ids: string[],
    accion: () => Promise<void>,
    texto: string,
  ) {
    setOcupado(true);
    setError("");
    try {
      await accion();
      setSaliendo(new Set(ids));
      await new Promise((r) => setTimeout(r, 350));
      setCargas((cs) => {
        const quedan = (cs ?? []).filter((c) => !ids.includes(c.id));
        alCambiar(quedan.length);
        return quedan;
      });
      setMarcadas(new Set());
      setMensaje(texto);
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setSaliendo(new Set());
      setOcupado(false);
    }
  }

  function asignar(xs: Item[], repartidorId: string) {
    if (!repartidorId || xs.length === 0) return;
    const ids = xs.map((x) => x.c.id);
    return conAnimacion(
      ids,
      async () => {
        for (let i = 0; i < ids.length; i += 200) {
          const { error: e } = await supabase
            .from("cargas")
            .update({ repartidor_id: repartidorId, por_asignar: false })
            .in("id", ids.slice(i, i + 200));
          if (e) throw e;
        }
      },
      `✓ ${ids.length} ${ids.length === 1 ? "envío asignado" : "envíos asignados"} a ${nombreDe(porId.get(repartidorId))}.`,
    );
  }

  /** Ya lo cargó un repartidor: se queda la de él (corregida o no) y se borra tu copia. */
  async function unir(xs: Item[], corregir: boolean) {
    const { data: u } = await supabase.auth.getUser();
    const marca = {
      revisado_en: new Date().toISOString(),
      revisado_por: u.user?.id ?? null,
    };
    return conAnimacion(
      xs.map((x) => x.c.id),
      async () => {
        for (const x of xs) {
          const otro = x.otro as Carga;
          const cambios = corregir
            ? cambiosParaCorregir(x.diferencias, referenciaDe(x.c))
            : {};
          const { error: e1 } = await supabase
            .from("cargas")
            .update({ ...cambios, ...marca })
            .eq("id", otro.id);
          if (e1) throw e1;
          const { error: e2 } = await supabase
            .from("cargas")
            .delete()
            .eq("id", x.c.id);
          if (e2) throw e2;
        }
      },
      `✓ ${xs.length} ${xs.length === 1 ? "envío cotejado" : "envíos cotejados"}${corregir ? " y corregidos" : ""}: quedó la carga del repartidor, sin duplicar.`,
    );
  }

  async function cambiarDistancia(c: Carga, d: Distancia) {
    const { error: e } = await supabase
      .from("cargas")
      .update({ distancia: d, distancia_cambiada: true })
      .eq("id", c.id);
    if (e) return setError(mensajeError(e));
    setCargas((cs) =>
      (cs ?? []).map((x) =>
        x.id === c.id ? { ...x, distancia: d, distancia_cambiada: true } : x,
      ),
    );
  }

  async function borrar(c: Carga) {
    if (
      !confirm(
        `¿Borrar "${c.direccion || c.codigo}"? Es solo tu carga sin asignar.`,
      )
    )
      return;
    await conAnimacion(
      [c.id],
      async () => {
        const { error: e } = await supabase
          .from("cargas")
          .delete()
          .eq("id", c.id);
        if (e) throw e;
      },
      "Borrado.",
    );
  }

  async function verFoto(c: Carga) {
    if (!c.foto_path) return;
    const { data, error: e } = await supabase.storage
      .from("etiquetas")
      .createSignedUrl(c.foto_path, 600);
    if (e || !data)
      return setError(e ? mensajeError(e) : "No se encontró la foto");
    window.open(data.signedUrl, "_blank", "noopener");
  }

  if (cargas === null)
    return (
      <div className="tarjeta relleno">Cargando las fotos sin asignar…</div>
    );

  return (
    <>
      {error && (
        <div
          className="tarjeta relleno"
          style={{ color: "var(--rojo, #b3261e)" }}
        >
          {error}
        </div>
      )}
      {items.length === 0 && !error && (
        <div className="tarjeta relleno vacio">
          🎉 No hay fotos sin asignar. Para cargar: en la app, Anotar → sacá o
          elegí las fotos → «¿Para quién son?» → <b>Sin asignar</b>.
        </div>
      )}
      {items.length > 0 && (
        <>
          <div className="tarjeta filtros">
            <select
              className="campo"
              aria-label="Zona"
              value={zona}
              onChange={(e) => setZona(e.target.value)}
            >
              <option value="">Todas las zonas ({items.length})</option>
              {zonas.map((z) => (
                <option key={z} value={z}>
                  {z} ({items.filter((x) => zonaDe(x.c) === z).length})
                </option>
              ))}
            </select>
            <input
              className="campo"
              placeholder="Buscar dirección o código…"
              value={buscar}
              onChange={(e) => setBuscar(e.target.value)}
              style={{ flex: "1 1 200px" }}
            />
          </div>
          {mensaje && (
            <div
              style={{ color: "var(--verde)", fontSize: 14, fontWeight: 600 }}
            >
              {mensaje}
            </div>
          )}

          {yaCargados.length > 0 && (
            <section
              className="tarjeta relleno"
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 10,
                borderLeft: "4px solid var(--ambar)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  gap: 10,
                  flexWrap: "wrap",
                  alignItems: "center",
                }}
              >
                <h2 style={{ margin: 0, flex: 1 }}>
                  Ya los cargó un repartidor ({yaCargados.length})
                </h2>
                {coinciden.length > 0 && (
                  <button
                    className="boton primario"
                    disabled={ocupado}
                    onClick={() => unir(coinciden, false)}
                  >
                    ✓ Aprobar los {coinciden.length} que coinciden
                  </button>
                )}
              </div>
              <p style={{ margin: 0, fontSize: 13, color: "var(--gris)" }}>
                No se duplican: se queda la carga del repartidor y se borra tu
                foto. Si algo no coincide, elegís cuál vale.
              </p>
              {yaCargados.map((x) => {
                const otro = x.otro as Carga;
                return (
                  <div
                    key={x.c.id}
                    className={
                      saliendo.has(x.c.id) ? "fila-saliendo" : undefined
                    }
                    style={{
                      border: "1px solid var(--borde-suave)",
                      borderRadius: 12,
                      padding: 12,
                      display: "flex",
                      gap: 12,
                      flexWrap: "wrap",
                    }}
                  >
                    <div style={{ flex: "1 1 260px" }}>
                      <div style={{ fontWeight: 600 }}>
                        {x.c.direccion || otro.direccion || x.c.codigo}
                      </div>
                      <div style={{ fontSize: 12, color: "var(--gris)" }}>
                        Lo cargó {nombreDe(porId.get(otro.repartidor_id))} el{" "}
                        {fechaCorta(otro.fecha_retiro)} · {x.c.codigo}
                      </div>
                      {x.diferencias.length === 0 ? (
                        <div
                          style={{
                            color: "var(--verde)",
                            fontSize: 14,
                            marginTop: 6,
                          }}
                        >
                          Coincide con tu foto ✓
                        </div>
                      ) : (
                        <div
                          style={{
                            display: "grid",
                            gap: 2,
                            marginTop: 6,
                            fontSize: 14,
                          }}
                        >
                          {x.diferencias.map((d) => (
                            <div key={d.campo}>
                              <b>{d.etiqueta}:</b>{" "}
                              <span
                                style={{
                                  color: "var(--rojo, #b3261e)",
                                  textDecoration: "line-through",
                                }}
                              >
                                {d.cargado}
                              </span>{" "}
                              →{" "}
                              <span
                                style={{
                                  color: "var(--verde)",
                                  fontWeight: 600,
                                }}
                              >
                                {d.correcto}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
                        justifyContent: "center",
                      }}
                    >
                      {x.diferencias.length > 0 && (
                        <button
                          className="boton primario chico"
                          disabled={ocupado}
                          onClick={() => unir([x], true)}
                        >
                          Corregir con mi foto
                        </button>
                      )}
                      <button
                        className="boton borde chico"
                        disabled={ocupado}
                        onClick={() => unir([x], false)}
                      >
                        {x.diferencias.length
                          ? `Lo de ${nombreDe(porId.get(otro.repartidor_id))} está bien`
                          : "Aprobar"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </section>
          )}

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
                    : new Set(libres.map((x) => x.c.id)),
                )
              }
            >
              {todasMarcadas
                ? "Desmarcar todos"
                : `Marcar los ${libres.length} que se ven`}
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
                !destinoMasivo || marcadasVisibles.length === 0 || ocupado
              }
              onClick={() => asignar(marcadasVisibles, destinoMasivo)}
            >
              {ocupado ? "Asignando…" : "Asignar marcados"}
            </button>
          </div>

          <section className="tarjeta tabla">
            <table style={{ minWidth: 760 }}>
              <thead>
                <tr>
                  <th style={{ width: 36 }}></th>
                  <th>Dirección</th>
                  <th>Zona</th>
                  <th>Distancia</th>
                  <th>Repartidor</th>
                </tr>
              </thead>
              <tbody>
                {libres.map((x) => (
                  <tr
                    key={x.c.id}
                    className={
                      saliendo.has(x.c.id) ? "fila-saliendo" : undefined
                    }
                  >
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Marcar ${x.c.direccion || x.c.codigo}`}
                        checked={marcadas.has(x.c.id)}
                        onChange={() =>
                          setMarcadas((m) => {
                            const n = new Set(m);
                            if (n.has(x.c.id)) n.delete(x.c.id);
                            else n.add(x.c.id);
                            return n;
                          })
                        }
                      />
                    </td>
                    <td>
                      {x.c.direccion || (
                        <span style={{ color: "var(--ambar)" }}>
                          Solo QR (sin dirección)
                        </span>
                      )}
                      <div
                        style={{
                          fontSize: 12,
                          color: "var(--gris)",
                          display: "flex",
                          gap: 8,
                        }}
                      >
                        <span>
                          {fechaCorta(x.c.fecha_retiro)} ·{" "}
                          {x.c.codigo ?? "sin código"}
                        </span>
                        {x.c.foto_path && (
                          <button
                            className="enlace"
                            style={{ fontSize: 12 }}
                            onClick={() => verFoto(x.c)}
                          >
                            ver foto
                          </button>
                        )}
                        <button
                          className="enlace"
                          style={{ fontSize: 12 }}
                          onClick={() => borrar(x.c)}
                        >
                          borrar
                        </button>
                      </div>
                    </td>
                    <td>
                      {x.c.localidad || "—"}
                      {x.c.partido && (
                        <div style={{ fontSize: 12, color: "var(--gris)" }}>
                          {x.c.partido}
                        </div>
                      )}
                    </td>
                    <td>
                      {x.c.partido ? (
                        <PDistancia d={x.c.distancia} />
                      ) : (
                        <span
                          style={{ display: "inline-flex", gap: 4 }}
                          title="La zona no está en tus localidades: elegí corto o largo"
                        >
                          {(["corto", "largo"] as Distancia[]).map((d) => (
                            <button
                              key={d}
                              className={
                                x.c.distancia === d && x.c.distancia_cambiada
                                  ? "boton primario chico"
                                  : "boton borde chico"
                              }
                              onClick={() => cambiarDistancia(x.c, d)}
                            >
                              {d === "corto" ? "Corto" : "Largo"}
                            </button>
                          ))}
                        </span>
                      )}
                    </td>
                    <td>
                      <select
                        className="campo"
                        style={{ minHeight: 34 }}
                        aria-label="Repartidor"
                        value=""
                        disabled={ocupado}
                        onChange={(e) => asignar([x], e.target.value)}
                      >
                        <option value="">Asignar a…</option>
                        {repartidores.map((p) => (
                          <option key={p.id} value={p.id}>
                            {nombreDe(p)}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
                {libres.length === 0 && (
                  <tr>
                    <td colSpan={5} className="vacio">
                      No hay fotos libres con estos filtros
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>
        </>
      )}
    </>
  );
}
