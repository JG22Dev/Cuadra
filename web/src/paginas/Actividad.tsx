// Actividad: todo lo que pasó en Cuadra, quién lo hizo y qué cambió.
import { useEffect, useMemo, useState } from "react";
import {
  describir,
  etiquetaCampo,
  marcarActividadVista,
  valorLegible,
  type Registro,
} from "../lib/auditoria";
import { nombreDe, perfiles, useDatos } from "../lib/api";
import { useSesion } from "../lib/sesion";
import { mensajeError, supabase } from "../lib/supabase";
import { Estado_ } from "../ui/comun";

const LOTE = 300;
const hace = (dias: number) =>
  new Date(Date.now() - dias * 86400000).toISOString().slice(0, 10);

const SECCIONES: [string, string][] = [
  ["", "Todo"],
  ["cargas", "Envíos"],
  ["colectas", "Extras"],
  ["pagos,adelantos", "Pagos y adelantos"],
  ["tarifas,tarifas_admin,tarifas_logistica", "Tarifas"],
  ["perfiles", "Usuarios"],
  ["localidades", "Zonas"],
  ["cierres", "Cierres"],
];

export function Actividad() {
  const { perfil } = useSesion();
  const equipo = useDatos(perfiles, []);
  const porId = new Map((equipo.datos ?? []).map((p) => [p.id, p]));
  const nombre = (id: string | null) =>
    id === perfil?.id ? "Vos" : id ? nombreDe(porId.get(id)) : "Sistema";

  const [quien, setQuien] = useState(""); // '' todos · 'yo' · id de repartidor
  const [tipo, setTipo] = useState<"" | "cambios" | "vistas">("");
  const [seccion, setSeccion] = useState("");
  const [desde, setDesde] = useState(hace(7));
  const [hasta, setHasta] = useState(hace(0));
  const [registros, setRegistros] = useState<Registro[]>([]);
  const [hayMas, setHayMas] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => marcarActividadVista(), []);

  async function traer(desdeFila: number) {
    setCargando(true);
    setError("");
    try {
      let q = supabase
        .from("auditoria")
        .select("*")
        .gte("en", `${desde}T00:00:00-03:00`)
        .lte("en", `${hasta}T23:59:59-03:00`)
        .order("en", { ascending: false })
        .range(desdeFila, desdeFila + LOTE - 1);
      if (quien === "yo") q = q.eq("usuario_id", perfil?.id ?? "");
      else if (quien)
        q = q.or(`usuario_id.eq.${quien},repartidor_id.eq.${quien}`);
      if (tipo === "cambios") q = q.neq("accion", "ver");
      if (tipo === "vistas") q = q.eq("accion", "ver");
      if (seccion) q = q.in("tabla", seccion.split(","));
      const { data, error: e } = await q;
      if (e) throw e;
      const nuevos = (data ?? []) as Registro[];
      setRegistros((r) => (desdeFila === 0 ? nuevos : [...r, ...nuevos]));
      setHayMas(nuevos.length === LOTE);
    } catch (e) {
      const t = mensajeError(e);
      setError(
        /auditoria/.test(t)
          ? "Falta correr la migración 007 en Supabase (SQL Editor) para ver la actividad."
          : t,
      );
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    if (perfil) traer(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quien, tipo, seccion, desde, hasta, perfil?.id]);

  const porDia = useMemo(() => {
    const m = new Map<string, Registro[]>();
    for (const r of registros) {
      const dia = new Date(r.en).toLocaleDateString("es-AR", {
        weekday: "long",
        day: "numeric",
        month: "numeric",
      });
      m.set(dia, [...(m.get(dia) ?? []), r]);
    }
    return [...m.entries()];
  }, [registros]);

  const cuenta = (u: "yo" | "otros") =>
    registros.filter(
      (r) =>
        r.accion !== "ver" &&
        (u === "yo"
          ? r.usuario_id === perfil?.id
          : r.usuario_id !== perfil?.id),
    ).length;

  return (
    <>
      <div>
        <h1>Actividad</h1>
        <p className="sub">
          Todo lo que se hizo en Cuadra: quién cargó, cambió o borró algo, y qué
          páginas abriste vos. Lo ves solo vos (admin). Filtrá por persona para
          ver qué estuvo haciendo cada repartidor.
        </p>
      </div>

      <div className="tarjeta filtros">
        <select
          className="campo"
          aria-label="Quién"
          value={quien}
          onChange={(e) => setQuien(e.target.value)}
        >
          <option value="">Todos</option>
          <option value="yo">Solo lo mío</option>
          {(equipo.datos ?? [])
            .filter((p) => p.id !== perfil?.id)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {nombreDe(p)}
              </option>
            ))}
        </select>
        <select
          className="campo"
          aria-label="Qué"
          value={tipo}
          onChange={(e) => setTipo(e.target.value as typeof tipo)}
        >
          <option value="">Cambios y páginas vistas</option>
          <option value="cambios">Solo cambios</option>
          <option value="vistas">Solo páginas vistas</option>
        </select>
        <select
          className="campo"
          aria-label="Sección"
          value={seccion}
          onChange={(e) => setSeccion(e.target.value)}
        >
          {SECCIONES.map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
        <label
          className="etiqueta"
          style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
        >
          Desde{" "}
          <input
            className="campo"
            type="date"
            value={desde}
            max={hasta}
            onChange={(e) => setDesde(e.target.value)}
          />
        </label>
        <label
          className="etiqueta"
          style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
        >
          Hasta{" "}
          <input
            className="campo"
            type="date"
            value={hasta}
            min={desde}
            onChange={(e) => setHasta(e.target.value)}
          />
        </label>
      </div>

      <Estado_
        cargando={cargando && registros.length === 0}
        error={error || equipo.error}
      />

      {!error && registros.length > 0 && (
        <div style={{ fontSize: 13, color: "var(--gris)" }}>
          En lo que se ve: {cuenta("yo")} cambios tuyos y {cuenta("otros")} del
          equipo.
        </div>
      )}

      {porDia.map(([dia, lista]) => (
        <section
          key={dia}
          className="tarjeta relleno"
          style={{ display: "grid", gap: 2 }}
        >
          <h2 style={{ margin: "0 0 6px", textTransform: "capitalize" }}>
            {dia}
          </h2>
          {lista.map((r) => {
            const d = describir(r);
            const mio = r.usuario_id === perfil?.id;
            return (
              <div
                key={r.id}
                style={{
                  display: "grid",
                  gridTemplateColumns: "52px 1fr",
                  gap: 8,
                  padding: "6px 0",
                  borderTop: "1px solid var(--borde-suave)",
                  opacity: r.accion === "ver" ? 0.6 : 1,
                }}
              >
                <span
                  style={{
                    fontSize: 13,
                    color: "var(--gris)",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {new Date(r.en).toLocaleTimeString("es-AR", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
                <div style={{ fontSize: 14 }}>
                  <b style={{ color: mio ? "var(--azul)" : undefined }}>
                    {nombre(r.usuario_id)}
                  </b>{" "}
                  {d.verbo} {d.objeto}
                  {r.repartidor_id &&
                    r.repartidor_id !== r.usuario_id &&
                    r.tabla !== "perfiles" && (
                      <span style={{ color: "var(--gris)" }}>
                        {" "}
                        · de {nombre(r.repartidor_id)}
                      </span>
                    )}
                  {d.detalle.length > 0 && (
                    <div
                      style={{
                        fontSize: 13,
                        color: "var(--gris)",
                        display: "flex",
                        flexWrap: "wrap",
                        gap: "2px 12px",
                      }}
                    >
                      {d.detalle.map((x) => (
                        <span key={x.campo}>
                          {etiquetaCampo(x.campo)}:{" "}
                          <s>
                            {valorLegible(x.campo, x.antes, (id) => nombre(id))}
                          </s>{" "}
                          →{" "}
                          <b>
                            {valorLegible(x.campo, x.despues, (id) =>
                              nombre(id),
                            )}
                          </b>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      ))}

      {!cargando && !error && registros.length === 0 && (
        <div className="tarjeta relleno vacio">
          No hay actividad con estos filtros.
        </div>
      )}
      {hayMas && (
        <button
          className="boton borde"
          disabled={cargando}
          onClick={() => traer(registros.length)}
        >
          {cargando ? "Cargando…" : "Ver más"}
        </button>
      )}
    </>
  );
}
